import { WebsocketEvents } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { BadRequestError, ResourceNotFoundError, SocketNotReadyError } from '@server/exceptions';
import { joinScene, socketServerRef } from '@server/socket';
import type { AppSocket } from '@server/socket-server';
import { readSceneJson } from '@server/storage/scene-files';
import { createFileTree } from '@server/storage/file-tree';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import { RoomService } from '../room/service';
import { AudioService } from '../audio/service';
import { SceneModel } from './model';
import { relative, sep } from 'node:path';

const toScenePath = (roomId: string, file: string) =>
  `/${relative(STORAGE.getSceneDir(roomId), file).split(sep).join('/')}`;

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
  extension: '.excalidraw',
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
          file: STORAGE.getSceneFilePathForContent(roomId, scene.name, scene.filePath),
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
      const { activeSceneId } = RoomService.getById(roomId);
      for (const sceneId of ids) {
        db.query(
          `UPDATE player SET scene_id = $activeSceneId WHERE room_id = $roomId AND scene_id = $sceneId`,
        ).run({ $activeSceneId: activeSceneId, $roomId: roomId, $sceneId: sceneId });
        db.query(`DELETE FROM scene WHERE id = $sceneId AND room_id = $roomId`).run({
          $sceneId: sceneId,
          $roomId: roomId,
        });
      }
    },
  },
  // Persist first, so copies include unsaved in-memory changes.
  beforeCopy: async (roomId, ids) => {
    for (const sceneId of ids) await RoomStore.persistScene({ roomId, sceneId });
  },
  beforeDelete: (roomId, ids) => {
    if (ids.includes(RoomService.getById(roomId).activeSceneId)) {
      throw new BadRequestError('Cannot delete the active scene');
    }
  },
  afterDelete: async (roomId, ids) => {
    for (const sceneId of ids) RoomStore.unloadScene({ roomId, sceneId });
    const deleted = new Set(ids);
    await moveConnectedPlayers(roomId, RoomService.getById(roomId).activeSceneId, (socket) =>
      deleted.has(socket.data.sceneId ?? ''),
    );
  },
});

export abstract class SceneService {
  static readonly tree = tree;

  static getEntityById({ sceneId, roomId }: { sceneId: string; roomId: string }) {
    return db
      .query<SceneModel.Entity, { $id: string; $roomId: string }>(
        `SELECT * FROM scene WHERE id = $id AND room_id = $roomId`,
      )
      .get({ $id: sceneId, $roomId: roomId });
  }

  static getById({ sceneId, roomId }: { sceneId: string; roomId: string }) {
    const scene = this.getEntityById({ sceneId, roomId });
    if (!scene) throw new ResourceNotFoundError();
    return SceneModel.fromDB(scene);
  }

  static getFilePathById({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    const scene = this.getEntityById({ sceneId, roomId });
    if (!scene) throw new ResourceNotFoundError();
    return STORAGE.getSceneFilePathForContent(scene.room_id, scene.name, scene.filePath);
  }

  static async getContentById({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    return readSceneJson(this.getFilePathById({ roomId, sceneId }));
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
    await RoomStore.loadScene({ roomId, sceneId });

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
    AudioService.playScene(roomId, sceneId);
  }
}
