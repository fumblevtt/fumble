import { decodeJwt } from 'jose';
import { accessCookieName } from '@server/auth/player';
import type { EmitEventMap, ListenEventMap } from '@fumblevtt/shared';
import {
  BoardLayer,
  boardElements,
  createSceneDocument,
  OWNER_KEY,
  Permission,
} from '@fumblevtt/shared';
import {
  asElementId,
  asLayerId,
  asOrderKey,
  type ChangeOperation,
  createChangeSet,
  createEditor,
  type DocumentRecord,
  type ElementRecord,
} from '@neo-excalidraw/core';
import { STORAGE } from '@server/config/storage';
import { db, initializeDatabase } from '@server/db/client';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import type { Database } from 'bun:sqlite';
import { mkdirSync, rmSync } from 'fs';
import { createServer } from 'node:http';
import { join } from 'path';
import { Server } from 'socket.io';

export type RoomFixtureOptions = {
  name?: string;
  roomId?: string;
  accountId?: string;
};

let testDatabase: Database | undefined;

export function getTestDatabase(): Database {
  if (testDatabase) return testDatabase;

  process.env.NODE_ENV = 'test';
  initializeDatabase();
  testDatabase = db;
  return testDatabase;
}

function createAccountFixture(db: Database): string {
  const accountId = crypto.randomUUID();
  db.query(
    `INSERT INTO accounts (id, name, email, password, permission) VALUES (?, ?, ?, ?, ?)`,
  ).run(accountId, 'Test Account', `test-${accountId}@test.local`, 'hashed', 'User');
  return accountId;
}

export function createRoomFixture(
  db: Database,
  options: RoomFixtureOptions = {},
): { roomId: string; ownerId: string; sceneId: string; accountId: string } {
  const roomId = options.roomId ?? crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const sceneId = crypto.randomUUID();
  const name = options.name ?? 'Test Room';
  const accountId = options.accountId ?? createAccountFixture(db);

  db.transaction(() => {
    db.query('PRAGMA defer_foreign_keys = ON').run();
    db.query(`INSERT INTO scene (id, room_id, name, filePath) VALUES (?, ?, ?, ?)`).run(
      sceneId,
      roomId,
      'Default Scene',
      '/Default Scene.board.json',
    );
    db.query(
      `INSERT INTO room (id, owner_id, active_scene_id, name, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(roomId, ownerId, sceneId, name, accountId, accountId);
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(ownerId, roomId, sceneId, sceneId, 'Game Master', Permission.Gamemaster);
    db.query(`INSERT INTO account_room (account_id, room_id) VALUES (?, ?)`).run(accountId, roomId);
  })();

  return { roomId, ownerId, sceneId, accountId };
}

export function playerCookie(token: string) {
  const { roomId } = decodeJwt(token);
  return `${accessCookieName(typeof roomId === 'string' ? roomId : '')}=${token}`;
}

export function cookieAuth(token: string) {
  const { roomId } = decodeJwt(token);
  return { extraHeaders: { cookie: playerCookie(token) }, auth: { roomId } };
}

export type TestSocketServer = {
  io: Server<ListenEventMap, EmitEventMap>;
  port: number;
  cleanup: () => Promise<void>;
};

export async function initSocketServerForTests(): Promise<TestSocketServer> {
  const httpServer = createServer();
  const io = new Server<ListenEventMap, EmitEventMap>(httpServer);
  registerSocketHandlers(io);
  socketServerRef.current = io;

  await new Promise<void>((resolve) => {
    httpServer.listen(0, () => resolve());
  });
  const port = (httpServer.address() as { port: number }).port;

  return {
    io,
    port,
    cleanup: async () => {
      socketServerRef.current = null;
      io.disconnectSockets(true);
      httpServer.closeAllConnections();
      await io.close();
    },
  };
}

export function waitFor<T = unknown>(
  socket: { once: (event: string, fn: (...args: unknown[]) => void) => void },
  event: string,
): Promise<T> {
  return new Promise((resolve) => {
    socket.once(event, (...args: unknown[]) => {
      resolve(args[0] as T);
    });
  });
}

/** Writes a fresh board file for the scene, with extra records (elements, assets) if given. */
export async function copyTestSceneToStorage(
  roomId: string,
  sceneId: string,
  records: readonly DocumentRecord[] = [],
): Promise<string> {
  const scene = db
    .query<{ name: string; filePath: string }, { $id: string; $roomId: string }>(
      'SELECT name, filePath FROM scene WHERE id = $id AND room_id = $roomId',
    )
    .get({ $id: sceneId, $roomId: roomId });
  const destPath = scene
    ? STORAGE.getSceneFileByPath(roomId, scene.filePath)
    : STORAGE.getSceneFilePath(roomId, sceneId);
  mkdirSync(join(destPath, '..'), { recursive: true });
  const document = createSceneDocument(sceneId);
  const editor = createEditor({
    elements: boardElements,
    document: { ...document, records: [...document.records, ...records] },
  });
  await Bun.write(destPath, editor.io.stringify(editor.io.exportDocument(), { space: 2 }));
  editor.dispose();
  return destPath;
}

/** A board element record, as a client creates it. */
export function boardElement(
  id: string,
  overrides: Partial<Omit<ElementRecord, 'kind' | 'id'>> & {
    layerId?: string;
    owner?: string;
  } = {},
): ElementRecord {
  const { owner, layerId, ...rest } = overrides;
  return {
    kind: 'element',
    id: asElementId(id),
    type: 'core.rectangle',
    typeVersion: 1,
    layerId: asLayerId(layerId ?? BoardLayer.Token),
    order: asOrderKey('a0'),
    x: 0,
    y: 0,
    w: 100,
    h: 100,
    rotation: 0,
    flipX: false,
    flipY: false,
    hidden: false,
    locked: false,
    opacity: 1,
    props: {},
    ...(owner === undefined ? {} : { data: { [OWNER_KEY]: owner } }),
    ...rest,
  };
}

export const changeSet = (ops: readonly ChangeOperation[]) =>
  createChangeSet(crypto.randomUUID(), { kind: 'local-user' }, ops);

export function cleanupTestStorage(): void {
  try {
    rmSync(STORAGE.getRootDir(), { recursive: true, force: true });
  } catch {}
}
