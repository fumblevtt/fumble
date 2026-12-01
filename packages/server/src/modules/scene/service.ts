import { WebsocketEvents } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { BadRequestError, ResourceNotFoundError, SocketNotReadyError } from '@server/exceptions';
import { joinScene, socketServerRef } from '@server/socket';
import type { AppSocket } from '@server/socket-server';
import { createFileTree } from '@server/storage/file-tree';
import { TRASH_FOLDER } from '@server/storage/trash';
import { SceneHosts } from '@server/board/scene-host';
import { SocketStore } from '@server/store/socket';
import { RoomService } from '../room/service';
import { SceneModel } from './model';
import { relative, sep } from 'node:path';

export const SCENE_EXTENSION = '.board.json';

const toScenePath = (roomId: string, file: string) =>
  `/${relative(STORAGE.getSceneDir(roomId), file).split(sep).join('/')}`;

const LIVE = `filePath NOT LIKE '/${TRASH_FOLDER}/%'`;

const assertNotActive = (roomId: string, ids: readonly string[]) => {
  if (ids.includes(RoomService.getById(roomId).activeSceneId)) {
    throw new BadRequestError('Cannot delete the active scene');
  }
};

const sendPlayersToActiveScene = (roomId: string, ids: readonly string[]) => {
  const { activeSceneId } = RoomService.getById(roomId);
  for (const sceneId of ids) {
    db.query(
      `UPDATE player SET scene_id = $activeSceneId WHERE room_id = $roomId AND scene_id = $sceneId`,
    ).run({ $activeSceneId: activeSceneId, $roomId: roomId, $sceneId: sceneId });
  }
};

const scenesWithin = (roomId: string, path: string) =>
  db
    .query<{ id: string; filePath: string }, { $roomId: string }>(
      `SELECT id, filePath FROM scene WHERE room_id = $roomId AND ${LIVE}`,
    )
    .all({ $roomId: roomId })
    .filter((scene) => scene.filePath === path || scene.filePath.startsWith(`${path}/`))
    .map((scene) => scene.id);

async function moveConnectedPlayers(
  roomId: string,
  sceneId: string,
  shouldMove: (socket: AppSocket) => boolean = () => true,
) {
  const sockets = SocketStore.getRoomSockets(roomId).filter(shouldMove);
  if (sockets.length === 0) return;

  const server = socketServerRef.current;
  if (!server) throw new SocketNotReadyError();
  // One failing socket must not block the rest.
  for (const socket of sockets) {
    try {
      await joinScene(server, socket, sceneId, { moved: true });
    } catch (error) {
      console.error(`Failed to move socket ${socket.id} to scene ${sceneId}`, error);
    }
  }
}

const tree = createFileTree({
  kind: 'scene',
  root: (roomId) => STORAGE.getSceneDir(roomId),
  extension: SCENE_EXTENSION,
  emptyContent: '{}',
  rows: {
    list: (roomId) =>
      db
        .query<SceneModel.Entity, { $roomId: string }>(
          `SELECT * FROM scene WHERE room_id = $roomId`,
        )
        .all({ $roomId: roomId })
        .map((scene) => ({
          id: scene.id,
          file: STORAGE.getSceneFileByPath(roomId, scene.filePath),
        })),
    insert: (roomId, { id, file, name }) => {
      db.query(
        `INSERT INTO scene (id, room_id, name, filePath) VALUES ($id, $roomId, $name, $filePath)`,
      ).run({ $id: id, $roomId: roomId, $name: name, $filePath: toScenePath(roomId, file) });
    },
    relocate: (roomId, { id, file, name }) => {
      db.query(
        `UPDATE scene SET name = $name, filePath = $filePath, updated_at = unixepoch('subsec')
         WHERE id = $id AND room_id = $roomId`,
      ).run({ $name: name, $filePath: toScenePath(roomId, file), $id: id, $roomId: roomId });
    },
    delete: (roomId, ids) => {
      sendPlayersToActiveScene(roomId, ids);
      for (const sceneId of ids) {
        db.query(`DELETE FROM scene WHERE id = $sceneId AND room_id = $roomId`).run({
          $sceneId: sceneId,
          $roomId: roomId,
        });
      }
    },
  },
  // Persist first, so copies include unsaved in-memory changes.
  beforeCopy: async (roomId, ids) => {
    for (const sceneId of ids) SceneHosts.persist(roomId, sceneId);
  },
  beforeDelete: assertNotActive,
  beforeTrash: (roomId, ids) => {
    assertNotActive(roomId, ids);
    for (const sceneId of ids) SceneHosts.persist(roomId, sceneId);
    sendPlayersToActiveScene(roomId, ids);
  },
  afterDelete: (roomId, ids) => leaveScenes(roomId, ids),
});

async function leaveScenes(roomId: string, ids: readonly string[]) {
  for (const sceneId of ids) SceneHosts.discard(roomId, sceneId);
  const deleted = new Set(ids);
  await moveConnectedPlayers(roomId, RoomService.getById(roomId).activeSceneId, (socket) =>
    deleted.has(socket.data.sceneId ?? ''),
  );
}

export abstract class SceneService {
  static readonly tree = tree;

  static getEntityById({ sceneId, roomId }: { sceneId: string; roomId: string }) {
    return db
      .query<SceneModel.Entity, { $id: string; $roomId: string }>(
        `SELECT * FROM scene WHERE id = $id AND room_id = $roomId AND ${LIVE}`,
      )
      .get({ $id: sceneId, $roomId: roomId });
  }

  static async trash(roomId: string, path: string, owner: string) {
    const ids = scenesWithin(roomId, path);
    const trashId = tree.trash(roomId, { path }, owner);
    await leaveScenes(roomId, ids);
    return trashId;
  }

  static getById({ sceneId, roomId }: { sceneId: string; roomId: string }) {
    const scene = this.getEntityById({ sceneId, roomId });
    if (!scene) throw new ResourceNotFoundError();
    return SceneModel.fromDB(scene);
  }

  static getFilePathById({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const scene = this.getEntityById({ sceneId, roomId });
    if (!scene) throw new ResourceNotFoundError();
    return STORAGE.getSceneFileByPath(scene.room_id, scene.filePath);
  }

  static create({
    roomId,
    sceneId,
    name = 'Landing',
  }: {
    roomId: string;
    sceneId?: string;
    name?: string;
  }) {
    return tree.create(roomId, { id: sceneId, name, parentPath: '/' });
  }

  static async activate({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    if (!this.getEntityById({ sceneId, roomId })) throw new ResourceNotFoundError();
    await SceneHosts.load(roomId, sceneId);

    db.transaction(() => {
      db.query(`UPDATE room SET active_scene_id = $sceneId WHERE id = $roomId`).run({
        $sceneId: sceneId,
        $roomId: roomId,
      });

      db.query(
        `UPDATE player SET scene_id = $sceneId, active_scene_id = $sceneId WHERE room_id = $roomId`,
      ).run({
        $sceneId: sceneId,
        $roomId: roomId,
      });
    })();

    await moveConnectedPlayers(roomId, sceneId, (socket) => socket.data.follows === true);
    socketServerRef.current?.to(roomId).emit(WebsocketEvents.SCENE_ACTIVATE, { sceneId });
  }
}
