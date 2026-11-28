import { decodeJwt } from 'jose';
import { accessCookieName } from '@server/auth/player';
import type { EmitEventMap, ListenEventMap } from '@fumblevtt/shared';
import { Permission } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db, initializeDatabase } from '@server/db/client';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import type { Database } from 'bun:sqlite';
import { copyFileSync, mkdirSync, rmSync } from 'fs';
import { createServer } from 'node:http';
import { dirname, join } from 'path';
import { Server } from 'socket.io';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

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
      '/Default Scene.excalidraw',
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

const TEST_SCENE_ASSET = join(__dirname, '../../assets/test-scene.excalidraw');

export async function copyTestSceneToStorage(
  roomId: string,
  sceneId: string,
  contentOverride?: { elements?: unknown[]; files?: Record<string, unknown>; appState?: unknown },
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
  copyFileSync(TEST_SCENE_ASSET, destPath);
  if (contentOverride !== undefined) {
    const data = (await Bun.file(destPath).json()) as Record<string, unknown>;
    if (contentOverride.elements !== undefined) data.elements = contentOverride.elements;
    if (contentOverride.files !== undefined) data.files = contentOverride.files;
    if (contentOverride.appState !== undefined) data.appState = contentOverride.appState;
    await Bun.write(destPath, JSON.stringify(data, null, 2));
  }
  return destPath;
}

export function cleanupTestStorage(): void {
  try {
    rmSync(STORAGE.getRootDir(), { recursive: true, force: true });
  } catch {}
}
