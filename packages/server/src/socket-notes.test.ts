import { ChangeSet } from '@codemirror/state';
import type { EmitEventMap, ListenEventMap, NoteSession, NoteUpdate } from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { NoteService } from '@server/modules/note/service';
import { PermissionService } from '@server/modules/permission/service';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { NoteStore } from '@server/store/notes';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  waitFor,
} from '@server/test/helpers';
import { SceneHosts } from '@server/board/scene-host';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

let httpServer: ReturnType<typeof createServer>;
let io: Server<ListenEventMap, EmitEventMap>;
let roomId: string;
let gmId: string;
let noteId: string;
const clients: Socket[] = [];

async function connect(userId: string, role: Permission) {
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const port = (httpServer.address() as { port: number }).port;
  const client = ioClient(`http://localhost:${port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);
  await waitFor(client, 'connect');
  return client;
}

const open = (client: Socket) =>
  new Promise<NoteSession | null>((resolve) =>
    client.emit(WebsocketEvents.NOTE_OPEN, noteId, resolve),
  );

const push = (client: Socket, version: number, updates: NoteUpdate[]) =>
  new Promise<boolean>((resolve) =>
    client.emit(WebsocketEvents.NOTE_PUSH, { noteId, version, updates }, resolve),
  );

const insert = (length: number, at: number, text: string): NoteUpdate => ({
  clientID: 'tab',
  changes: ChangeSet.of({ from: at, insert: text }, length).toJSON(),
});

const gmTree = () => ({ roomId, ownerId: gmId });

const fileContent = () => readFileSync(NoteService.tree.getFileById(gmTree(), noteId), 'utf8');

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  gmId = fixture.ownerId;
  await copyTestSceneToStorage(roomId, fixture.sceneId);
  const note = NoteService.tree.create(gmTree(), { name: 'Lore', content: 'hello' });
  if (!note.id) throw new Error('note id missing');
  noteId = note.id;

  httpServer = createServer();
  io = new Server<ListenEventMap, EmitEventMap>(httpServer);
  registerSocketHandlers(io);
  socketServerRef.current = io;
  await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  socketServerRef.current = null;
  io.disconnectSockets(true);
  httpServer.closeAllConnections();
  await io.close();
  NoteStore.clearForTesting();
  SocketStore.sockets = {};
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  PermissionService.clearCache();
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

test('two tabs editing a note get each other’s changes and it is saved', async () => {
  const first = await connect(gmId, Permission.Gamemaster);
  const second = await connect(gmId, Permission.Gamemaster);
  expect(await open(first)).toMatchObject({ version: 0, doc: 'hello' });
  expect(await open(second)).toMatchObject({ version: 0, doc: 'hello' });

  const received = waitFor<{ version: number; updates: NoteUpdate[] }>(
    second,
    WebsocketEvents.NOTE_UPDATES,
  );
  expect(await push(first, 0, [insert(5, 5, ' world')])).toBe(true);

  const { version, updates } = await received;
  expect(version).toBe(0);
  expect(updates).toHaveLength(1);
  const saved = await new Promise<boolean>((resolve) =>
    second.emit(WebsocketEvents.NOTE_SAVE, noteId, resolve),
  );
  expect(saved).toBe(true);
  expect(fileContent()).toBe('hello world');
});

test('a push on an old version is refused, and the missing updates can be pulled', async () => {
  const first = await connect(gmId, Permission.Gamemaster);
  const second = await connect(gmId, Permission.Gamemaster);
  await open(first);
  await open(second);
  await push(first, 0, [insert(5, 0, '> ')]);

  expect(await push(second, 0, [insert(5, 5, '!')])).toBe(false);
  const missing = await new Promise<NoteUpdate[] | null>((resolve) =>
    second.emit(WebsocketEvents.NOTE_PULL, { noteId, version: 0 }, resolve),
  );
  expect(missing).toHaveLength(1);
  expect(await push(second, 1, [insert(7, 7, '!')])).toBe(true);
  expect(NoteStore.peek({ roomId, noteId })).toBe('> hello!');
});

test('a note with CRLF line ends takes changes made to it in an editor', async () => {
  NoteService.save({ roomId, noteId, content: 'a\r\nb' });
  const client = await connect(gmId, Permission.Gamemaster);
  expect(await open(client)).toMatchObject({ doc: 'a\nb' });

  expect(await push(client, 0, [insert(3, 3, '!')])).toBe(true);
  expect(NoteStore.peek({ roomId, noteId })).toBe('a\nb!');
});

test('changes that do not fit the note are refused', async () => {
  const client = await connect(gmId, Permission.Gamemaster);
  await open(client);

  expect(await push(client, 0, [insert(3, 0, 'x')])).toBe(false);
  expect(await push(client, 0, [{ clientID: 'tab', changes: 'nonsense' }])).toBe(false);
  expect(NoteStore.peek({ roomId, noteId })).toBe('hello');
});

function addPlayer() {
  const playerId = crypto.randomUUID();
  db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)`).run(
    playerId,
    roomId,
    'Player',
    Permission.Player,
  );
  return playerId;
}

test("players may not open or change other players' notes", async () => {
  const player = await connect(addPlayer(), Permission.Player);

  expect(await open(player)).toBeNull();
  expect(await push(player, 0, [insert(5, 0, 'x')])).toBe(false);
});

test('players edit their own notes, and gamemasters edit them too', async () => {
  const playerId = addPlayer();
  const own = NoteService.tree.create(
    { roomId, ownerId: playerId },
    { name: 'Mine', content: 'abc' },
  );
  if (!own.id) throw new Error('note id missing');
  noteId = own.id;
  const player = await connect(playerId, Permission.Player);
  const gm = await connect(gmId, Permission.Gamemaster);

  expect(await open(player)).toMatchObject({ doc: 'abc' });
  expect(await open(gm)).toMatchObject({ doc: 'abc' });
  expect(await push(player, 0, [insert(3, 3, 'd')])).toBe(true);
  expect(await push(gm, 1, [insert(4, 4, 'e')])).toBe(true);
  expect(NoteStore.peek({ roomId, noteId })).toBe('abcde');
});

test('content saved over HTTP reaches the open editors', async () => {
  const client = await connect(gmId, Permission.Gamemaster);
  await open(client);

  const live = NoteStore.replace({ roomId, noteId }, 'replaced');

  expect(live?.version).toBe(0);
  expect(NoteStore.peek({ roomId, noteId })).toBe('replaced');
  expect(fileContent()).toBe('replaced');
});

test('a deleted note is not written again', async () => {
  const client = await connect(gmId, Permission.Gamemaster);
  await open(client);
  const { path } = NoteService.tree.getEntryById(gmTree(), noteId);

  await NoteService.tree.delete(gmTree(), { path });

  expect(NoteStore.peek({ roomId, noteId })).toBeNull();
  expect(await push(client, 0, [insert(5, 0, 'x')])).toBe(false);
});
