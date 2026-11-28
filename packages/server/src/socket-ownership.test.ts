import type {
  ElementActions,
  EmitEventMap,
  LayeredElement,
  ListenEventMap,
} from '@fumblevtt/shared';
import type { Radians } from '@excalidraw/excalidraw/math/types';
import { DEFAULT_TOKEN, Permission, tokenFileId, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { authorizeElementAction } from '@server/socket-elements';
import { projectTokenAction } from '@server/socket-tokens';
import { TokenService } from '@server/modules/token/service';
import { RoomStore, _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  waitFor,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

const element = (ownerId: string, extra: Partial<LayeredElement> = {}) =>
  ({
    id: 'e1',
    index: 'b0',
    type: 'rectangle',
    x: 0,
    customData: { layerId: 'token', ownerId },
    ...extra,
  }) as LayeredElement;

describe('authorizeElementAction', () => {
  const player = { userId: 'p', role: Permission.Player, canDraw: true };

  test('restricts assigned linked and independent tokens to movement, regardless of Draw', () => {
    for (const templateId of ['goblin', null]) {
      const token = element('p', {
        type: 'image',
        customData: {
          ownerId: 'p',
          layerId: 'token',
          token: { templateId, appearance: DEFAULT_TOKEN },
        },
      });
      const result = authorizeElementAction(
        ['update', 'e1', { x: 30, width: 999, angle: 2 as Radians }],
        token,
        player,
      );
      expect(result.action).toEqual(['update', 'e1', { x: 30 }]);
      expect(result.correction?.[2]).toMatchObject({ x: 30 });
      expect(authorizeElementAction(['delete', 'e1'], token, player).action).toBeNull();
      expect(
        authorizeElementAction(['create', 'e2', { ...token, id: 'e2' }], undefined, player).action,
      ).toBeNull();
      expect(
        authorizeElementAction(['update', 'e1', { x: 30 }], token, { ...player, userId: 'other' })
          .action,
      ).toBeNull();
      expect(
        authorizeElementAction(['update', 'e1', { x: 30 }], token, {
          ...player,
          role: Permission.Viewer,
        }).action,
      ).toBeNull();
    }
  });

  test('prevents token creation through a pasted file id without token metadata', () => {
    const token = element('p', { type: 'image', fileId: tokenFileId('copy') });
    expect(
      authorizeElementAction(['create', token.id, token], undefined, player).action,
    ).toBeNull();
  });

  test('prevents players from turning their own element into a token', () => {
    const own = element('p', { type: 'image', fileId: null });
    expect(
      authorizeElementAction(
        ['update', 'e1', { type: 'image', fileId: tokenFileId('e1') }],
        own,
        player,
      ),
    ).toEqual({ action: null, correction: ['create', 'e1', own] });
  });

  test('rejects token file ids without a valid placed token, even from gamemasters', () => {
    const image = element('gm', { type: 'image', fileId: null });
    expect(
      projectTokenAction(
        'room',
        ['update', 'e1', { fileId: tokenFileId('e1') }],
        image,
        Permission.Gamemaster,
      ),
    ).toEqual({ action: null, correction: ['create', 'e1', image] });
  });

  test('refuses creates under another id and ignores ids in updates', () => {
    const gm = { userId: 'gm', role: Permission.Gamemaster, canDraw: true };
    for (const user of [player, gm]) {
      expect(authorizeElementAction(['create', 'e2', element('p')], undefined, user)).toEqual({
        action: null,
        correction: ['delete', 'e2'],
      });
      expect(
        authorizeElementAction(['update', 'e1', { id: 'e2', x: 5 }], element('p'), user).action,
      ).toEqual(['update', 'e1', { x: 5 }]);
    }
  });

  test('never reveals elements on the GM layer to players who target them', () => {
    const hidden = element('p', { customData: { layerId: 'gm', ownerId: 'p' } });
    for (const update of [
      ['update', 'e1', { x: 5 }],
      ['update', 'e1', { x: 5, strokeColor: 'red' }],
      ['delete', 'e1'],
      ['create', 'e1', element('p')],
    ] as ElementActions[]) {
      expect(authorizeElementAction(update, hidden, player)).toEqual({
        action: null,
        correction: ['delete', 'e1'],
      });
    }
    const assistant = { userId: 'a', role: Permission.Assistant, canDraw: false };
    expect(authorizeElementAction(['delete', 'e1'], hidden, assistant).correction).toEqual([
      'create',
      'e1',
      hidden,
    ]);
  });

  test('lets gamemasters and assistants change anything', () => {
    const update: ElementActions = ['update', 'e1', { x: 5 }];
    for (const role of [Permission.Gamemaster, Permission.Assistant]) {
      expect(
        authorizeElementAction(update, element('gm'), { userId: 'a', role, canDraw: true }),
      ).toEqual({
        action: update,
        correction: null,
      });
    }
  });

  test('lets players change and delete their own elements', () => {
    const update: ElementActions = ['update', 'e1', { x: 5 }];
    expect(authorizeElementAction(update, element('p'), player)).toEqual({
      action: update,
      correction: null,
    });
    expect(authorizeElementAction(['delete', 'e1'], element('p'), player).action).toEqual([
      'delete',
      'e1',
    ]);
  });

  test("keeps players from changing others' elements, and puts them back for them", () => {
    const theirs = element('gm');
    for (const update of [
      ['update', 'e1', { x: 5 }],
      ['delete', 'e1'],
    ] as ElementActions[]) {
      expect(authorizeElementAction(update, theirs, player)).toEqual({
        action: null,
        correction: ['create', 'e1', theirs],
      });
    }
  });

  test('makes what players create theirs, and never on the GM layer', () => {
    const created = element('someone-else', { customData: { layerId: 'gm', ownerId: 'x' } });
    const { action, correction } = authorizeElementAction(
      ['create', 'e1', created],
      undefined,
      player,
    );
    expect(action?.[2]).toMatchObject({ customData: { ownerId: 'p', layerId: 'token' } });
    expect(correction).toEqual(action);

    const own = element('p');
    expect(authorizeElementAction(['create', 'e1', own], undefined, player)).toEqual({
      action: ['create', 'e1', own],
      correction: null,
    });
  });

  test('keeps the owner and layer of a player’s element', () => {
    const { action } = authorizeElementAction(
      ['update', 'e1', { x: 5, customData: { ownerId: 'other', layerId: 'gm' } }],
      element('p'),
      player,
    );
    expect(action).toEqual(['update', 'e1', { x: 5 }]);
  });

  test("lets nobody without the Draw permission change others' elements, not even an assistant", () => {
    const assistant = { userId: 'a', role: Permission.Assistant, canDraw: false };
    expect(authorizeElementAction(['update', 'e1', { x: 1 }], element('gm'), assistant)).toEqual({
      action: null,
      correction: ['create', 'e1', element('gm')],
    });
  });

  describe('without the Draw permission', () => {
    const user = { userId: 'p', role: Permission.Player, canDraw: false };

    test('lets a user move their own elements', () => {
      const move: ElementActions = ['update', 'e1', { x: 1, y: 2, version: 3, versionNonce: 4 }];
      expect(authorizeElementAction(move, element('p'), user)).toEqual({
        action: move,
        correction: null,
      });
    });

    test('lets them change nothing else of it, and shows it as it was', () => {
      const update: ElementActions = ['update', 'e1', { x: 1, strokeColor: 'red', version: 3 }];
      expect(authorizeElementAction(update, element('p'), user)).toEqual({
        action: ['update', 'e1', { x: 1, version: 3 }],
        correction: ['create', 'e1', element('p', { x: 1, version: 3 })],
      });
      expect(
        authorizeElementAction(['update', 'e1', { strokeColor: 'red' }], element('p'), user),
      ).toEqual({ action: null, correction: ['create', 'e1', element('p')] });
    });

    test('lets them create and delete nothing', () => {
      expect(authorizeElementAction(['create', 'e1', element('p')], undefined, user)).toEqual({
        action: null,
        correction: ['delete', 'e1'],
      });
      expect(authorizeElementAction(['delete', 'e1'], element('p'), user)).toEqual({
        action: null,
        correction: ['create', 'e1', element('p')],
      });
    });
  });
});

describe('element changes of players over sockets', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server<ListenEventMap, EmitEventMap>;
  let roomId: string;
  let sceneId: string;
  let gmId: string;
  const clients: Socket[] = [];

  async function connect(userId: string, role: Permission) {
    if (role !== Permission.Gamemaster) {
      db.query(
        `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(userId, roomId, sceneId, sceneId, role, role);
    }
    const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
    const port = (httpServer.address() as { port: number }).port;
    const client = ioClient(`http://localhost:${port}`, {
      ...cookieAuth(token),
      transports: ['websocket'],
    });
    clients.push(client);
    await waitFor(client, 'connect');
    await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
    const received: ElementActions[] = [];
    client.on(WebsocketEvents.ELEMENTS, (action: ElementActions) => received.push(action));
    return { client, received };
  }

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    sceneId = fixture.sceneId;
    gmId = fixture.ownerId;
    await copyTestSceneToStorage(roomId, sceneId);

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
    SocketStore.sockets = {};
    _clearRoomStateForTesting();
    db.run('DELETE FROM token WHERE room_id = ?', [roomId]);
    db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
    db.run('DELETE FROM room');
    cleanupTestStorage();
  });

  test('a player cannot add, change or remove images over the socket', async () => {
    const gm = await connect(gmId, Permission.Gamemaster);
    const gmFiles: unknown[] = [];
    gm.client.on(WebsocketEvents.FILES, (action: unknown) => gmFiles.push(action));
    const player = await connect(crypto.randomUUID(), Permission.Player);

    const file = { id: 'f1', dataURL: 'data:image/png;base64,', mimeType: 'image/png', created: 1 };
    player.client.emit(WebsocketEvents.FILES, ['create', 'f1', file as never]);
    await Bun.sleep(100);

    expect(RoomStore.getScene({ roomId, sceneId }).files.f1).toBeUndefined();
    expect(gmFiles).toEqual([]);
  });

  test("a player cannot move or delete the gamemaster's element", async () => {
    const gm = await connect(gmId, Permission.Gamemaster);
    const playerId = crypto.randomUUID();
    const player = await connect(playerId, Permission.Player);
    const gmElement = element(gmId);
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', gmElement]);
    await Bun.sleep(100);
    player.received.length = 0;

    player.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { x: 99 }]);
    player.client.emit(WebsocketEvents.ELEMENTS, ['delete', 'e1']);
    await Bun.sleep(100);

    expect(RoomStore.getScene({ roomId, sceneId }).elements.e1).toEqual(gmElement);
    expect(gm.received).toEqual([]);
    // The player's board is put back.
    expect(player.received).toEqual([
      ['create', 'e1', gmElement],
      ['create', 'e1', gmElement],
    ]);
  });

  test('assigned tokens only move over sockets, and keep their appearance and controller', async () => {
    const gm = await connect(gmId, Permission.Gamemaster);
    const playerId = crypto.randomUUID();
    const player = await connect(playerId, Permission.Player);
    const entry = TokenService.create(roomId, {
      name: 'Goblin',
      token: { ...DEFAULT_TOKEN, name: 'Goblin' },
    });
    const token = element(playerId, {
      type: 'image',
      fileId: tokenFileId('e1'),
      width: 50,
      height: 50,
      customData: {
        ownerId: playerId,
        layerId: 'token',
        token: {
          templateId: entry.id,
          appearance: { ...DEFAULT_TOKEN, name: 'Goblin' },
        },
      },
    });
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', token.id, token]);
    await Bun.sleep(100);
    gm.received.length = 0;
    player.client.emit(WebsocketEvents.ELEMENTS, [
      'update',
      token.id,
      {
        x: 90,
        width: 300,
        angle: 2,
        customData: { ownerId: gmId, layerId: 'gm' },
      },
    ]);
    player.client.emit(WebsocketEvents.ELEMENTS, ['delete', token.id]);
    await Bun.sleep(100);
    expect(RoomStore.getScene({ roomId, sceneId }).elements[token.id]).toMatchObject({
      x: 90,
      width: 50,
      height: 50,
      customData: { ownerId: playerId, layerId: 'token' },
    });
    expect(gm.received).toEqual([['update', token.id, { x: 90 }]]);
  });

  test('the sender gets the token as the server projected it', async () => {
    const gm = await connect(gmId, Permission.Gamemaster);
    const entry = TokenService.create(roomId, {
      name: 'Goblin',
      token: { ...DEFAULT_TOKEN, name: 'Goblin' },
    });
    const token = element(gmId, {
      type: 'image',
      fileId: tokenFileId('e1'),
      customData: {
        ownerId: gmId,
        layerId: 'token',
        token: {
          templateId: entry.id,
          appearance: { ...DEFAULT_TOKEN, name: 'Stale' },
        },
      },
    });
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', token.id, token]);
    await Bun.sleep(100);
    expect(gm.received).toHaveLength(1);
    expect(gm.received[0]?.[2]).toMatchObject({
      customData: { token: { appearance: { name: 'Goblin' } } },
    });
  });

  test('library changes and hidden token portraits only reach GMs until the token is revealed', async () => {
    const gm = await connect(gmId, Permission.Gamemaster);
    const player = await connect(crypto.randomUUID(), Permission.Player);
    let gmLibraryUpdates = 0;
    let playerLibraryUpdates = 0;
    gm.client.on(WebsocketEvents.TOKENS_UPDATE, () => {
      gmLibraryUpdates++;
    });
    player.client.on(WebsocketEvents.TOKENS_UPDATE, () => {
      playerLibraryUpdates++;
    });
    const template = { ...DEFAULT_TOKEN, name: 'Secret creature' };
    const entry = TokenService.create(roomId, { name: template.name, token: template });
    const token = element(gmId, {
      type: 'image',
      fileId: tokenFileId('e1'),
      customData: {
        ownerId: gmId,
        layerId: 'gm',
        token: {
          templateId: entry.id,
          appearance: template,
        },
      },
    });
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', token.id, token]);
    await Bun.sleep(100);
    await TokenService.update(roomId, entry.id ?? '', { ...template, ringColor: '#112233' });
    await Bun.sleep(100);
    expect(gmLibraryUpdates).toBe(2);
    expect(playerLibraryUpdates).toBe(0);
    expect(player.received).toEqual([]);
    gm.client.emit(WebsocketEvents.ELEMENTS, [
      'update',
      token.id,
      {
        customData: { ...token.customData, layerId: 'token' },
      },
    ]);
    await Bun.sleep(100);
    expect(player.received).toHaveLength(1);
    expect(player.received[0]?.[2]).toMatchObject({
      customData: { token: { appearance: { ringColor: '#112233' } } },
    });
  });
});
