import type { ChatMessage } from '@fumblevtt/sdk';
import { Permission, type SocketError, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { PermissionService } from '@server/modules/permission/service';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  type TestSocketServer,
  waitFor,
} from '@server/test/helpers';
import { SceneHosts } from '@server/board/scene-host';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

let server: TestSocketServer;
let roomId: string;
let gmId: string;
const clients: Socket[] = [];

function addPlayer(name: string, permission = Permission.Player): string {
  const id = crypto.randomUUID();
  db.query('INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)').run(
    id,
    roomId,
    name,
    permission,
  );
  return id;
}

async function connect(userId: string, role: Permission) {
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const client = ioClient(`http://localhost:${server.port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);
  await waitFor(client, 'connect');
  await new Promise((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, resolve));
  return client;
}

const send = (client: Socket, text: string, whisper?: boolean) =>
  new Promise<ChatMessage | SocketError>((resolve) =>
    client.emit(WebsocketEvents.CHAT_SEND, { text, whisper }, resolve),
  );

function collect(client: Socket): ChatMessage[] {
  const messages: ChatMessage[] = [];
  client.on(WebsocketEvents.CHAT_MESSAGE, (message: ChatMessage) => messages.push(message));
  return messages;
}

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  gmId = fixture.ownerId;
  await copyTestSceneToStorage(roomId, fixture.sceneId);
  server = await initSocketServerForTests();
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.disconnect();
  await server.cleanup();
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  SocketStore.sockets = {};
  PermissionService.clearCache();
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

test('broadcasts rolls to the room and whispers only to the sender and the gamemasters', async () => {
  const playerId = addPlayer('Player');
  const otherId = addPlayer('Other');
  const gm = await connect(gmId, Permission.Gamemaster);
  const player = await connect(playerId, Permission.Player);
  const other = await connect(otherId, Permission.Player);
  const [toGm, toPlayer, toOther] = [collect(gm), collect(player), collect(other)];

  const roll = await send(player, '/r 2d6+1');
  expect(roll).toMatchObject({ kind: 'roll', formula: '2d6+1', playerId });
  await send(player, '/r 1d20', true);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(toGm.map((message) => message.kind === 'roll' && message.formula)).toEqual([
    '2d6+1',
    '1d20',
  ]);
  expect(toPlayer).toHaveLength(2);
  expect(toOther).toHaveLength(1);
});

test('acknowledges refusals with an error', async () => {
  const viewerId = addPlayer('Viewer', Permission.Viewer);
  const viewer = await connect(viewerId, Permission.Viewer);
  expect(await send(viewer, 'hello')).toEqual({ error: 'Not allowed: chat' });
  expect(await send(viewer, '/r 1d6')).toEqual({ error: 'Not allowed: chat' });
});
