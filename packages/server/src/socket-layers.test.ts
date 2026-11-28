import type {
  ElementActions,
  EmitEventMap,
  LayeredElement,
  ListenEventMap,
} from '@fumblevtt/shared';
import { Permission, WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { resendCharacterLinks } from '@server/socket-server';
import { type ElementViewer, projectElementAction } from '@server/socket-elements';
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

// Indices that stack the layers in order, among the test scene's elements at a0 to a2.
const LAYER_INDEX: Record<string, string> = { background: 'a0V', gm: 'a1V', token: 'b0' };
const element = (layerId: string, extra: Partial<LayeredElement> = {}) =>
  ({
    id: 'e1',
    index: LAYER_INDEX[layerId] ?? 'b0',
    type: 'rectangle',
    isDeleted: false,
    x: 0,
    customData: { layerId },
    ...extra,
  }) as LayeredElement;

const player: ElementViewer = { isAdmin: false, canSeeLink: () => true };
const getPlayerElementAction = (
  update: ElementActions,
  before: LayeredElement | undefined,
  after: LayeredElement | undefined,
) => projectElementAction(update, before, after, player);

describe('projectElementAction', () => {
  const token = element('token');
  const gm = element('gm');

  test('gives gamemasters and assistants every change as it is', () => {
    const update: ElementActions = ['update', 'e1', { x: 5, link: 'fumble://note/n1' }];
    const admin: ElementViewer = { isAdmin: true, canSeeLink: () => false };
    expect(projectElementAction(update, gm, { ...gm, x: 5 }, admin)).toBe(update);
  });

  test('clears links the viewer may not open', () => {
    const viewer: ElementViewer = { isAdmin: false, canSeeLink: (link) => link === 'ok' };
    const linked = element('token', { link: 'fumble://note/n1' });
    expect(projectElementAction(['create', 'e1', linked], undefined, linked, viewer)).toEqual([
      'create',
      'e1',
      { ...linked, link: null },
    ]);
    expect(
      projectElementAction(['update', 'e1', { link: 'fumble://note/n1' }], token, linked, viewer),
    ).toEqual(['update', 'e1', { link: null }]);
    expect(projectElementAction(['update', 'e1', { link: 'ok' }], token, token, viewer)).toEqual([
      'update',
      'e1',
      { link: 'ok' },
    ]);
    // Moved off the GM layer: the whole element comes, without its link.
    expect(
      projectElementAction(
        ['update', 'e1', { customData: { layerId: 'token' } }],
        { ...linked, customData: { layerId: 'gm' } },
        linked,
        viewer,
      ),
    ).toEqual(['create', 'e1', { ...linked, link: null }]);
  });

  test('passes on changes to visible elements', () => {
    const update: ElementActions = ['update', 'e1', { x: 5 }];
    expect(getPlayerElementAction(update, token, { ...token, x: 5 })).toBe(update);
    expect(getPlayerElementAction(['create', 'e1', token], undefined, token)).toEqual([
      'create',
      'e1',
      token,
    ]);
    expect(getPlayerElementAction(['delete', 'e1'], token, undefined)).toEqual(['delete', 'e1']);
  });

  test('tells nothing of elements on the GM layer', () => {
    expect(getPlayerElementAction(['create', 'e1', gm], undefined, gm)).toBeNull();
    expect(getPlayerElementAction(['update', 'e1', { x: 5 }], gm, { ...gm, x: 5 })).toBeNull();
    expect(getPlayerElementAction(['delete', 'e1'], gm, undefined)).toBeNull();
  });

  test('creates an element moved off the GM layer, in full', () => {
    const moved = element('token', { x: 7 });
    expect(
      getPlayerElementAction(['update', 'e1', { customData: { layerId: 'token' } }], gm, moved),
    ).toEqual(['create', 'e1', moved]);
  });

  test('deletes an element moved onto the GM layer', () => {
    expect(
      getPlayerElementAction(['update', 'e1', { customData: { layerId: 'gm' } }], token, gm),
    ).toEqual(['delete', 'e1']);
  });
});

describe('element changes over sockets', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server<ListenEventMap, EmitEventMap>;
  let roomId: string;
  let sceneId: string;
  let gmId: string;
  const clients: Socket[] = [];

  async function connect(role: Permission, userId: string = crypto.randomUUID()) {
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
    await copyTestSceneToStorage(roomId, sceneId);

    httpServer = createServer();
    io = new Server<ListenEventMap, EmitEventMap>(httpServer);
    registerSocketHandlers(io);
    socketServerRef.current = io;
    await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));

    gmId = fixture.ownerId;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) client.disconnect();
    socketServerRef.current = null;
    io.disconnectSockets(true);
    httpServer.closeAllConnections();
    await io.close();
    SocketStore.sockets = {};
    db.run('DELETE FROM player WHERE room_id = ?', [roomId]);
    db.run('DELETE FROM room');
    cleanupTestStorage();
  });

  test('players see an element only once it leaves the GM layer, others see every change', async () => {
    const gm = await connect(Permission.Gamemaster, gmId);
    const assistant = await connect(Permission.Assistant);
    const player = await connect(Permission.Player);
    const settle = () => Bun.sleep(100);

    const hidden = element('gm');
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', hidden]);
    await settle();
    gm.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { x: 3 }]);
    await settle();
    expect(player.received).toEqual([]);
    expect(assistant.received).toEqual([
      ['create', 'e1', hidden],
      ['update', 'e1', { x: 3 }],
    ]);

    // Moved to the token layer: the player gets the whole element.
    gm.client.emit(WebsocketEvents.ELEMENTS, [
      'update',
      'e1',
      { customData: { layerId: 'token' } },
    ]);
    await settle();
    // Still just above the GM layer, which is the bottom of the token layer.
    expect(player.received).toEqual([
      ['create', 'e1', element('token', { x: 3, index: 'a1V' as LayeredElement['index'] })],
    ]);
    expect(assistant.received.at(-1)).toEqual([
      'update',
      'e1',
      { customData: { layerId: 'token' } },
    ]);

    // And back: it is deleted for the player only.
    gm.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { customData: { layerId: 'gm' } }]);
    await settle();
    expect(player.received.at(-1)).toEqual(['delete', 'e1']);
    expect(assistant.received.at(-1)).toEqual(['update', 'e1', { customData: { layerId: 'gm' } }]);
  });

  test('an element brought in front of a higher layer is put back for everyone, the sender too', async () => {
    const gm = await connect(Permission.Gamemaster, gmId);
    const assistant = await connect(Permission.Assistant);
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', element('background')]);
    await Bun.sleep(100);
    gm.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { index: 'c0' }]);
    await Bun.sleep(100);

    const [type, id, fix] = gm.received.at(-1) ?? [];
    expect([type, id]).toEqual(['update', 'e1']);
    // Back below the GM layer's diamond at a1.
    expect((fix as { index: string }).index < 'a1').toBe(true);
    expect(assistant.received.at(-1)).toEqual(gm.received.at(-1));
  });

  test('players see links only to what they may open', async () => {
    const gm = await connect(Permission.Gamemaster, gmId);
    const assistant = await connect(Permission.Assistant);
    const ownerId = crypto.randomUUID();
    const owner = await connect(Permission.Player, ownerId);
    const other = await connect(Permission.Player);
    const characterId = crypto.randomUUID();
    db.query(
      `INSERT INTO character (id, room_id, player_id, filePath) VALUES (?, ?, ?, '/c1.json')`,
    ).run(characterId, roomId, ownerId);
    const settle = () => Bun.sleep(100);

    const sheet = element('token', { link: `fumble://character/${characterId}` });
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', sheet]);
    gm.client.emit(WebsocketEvents.ELEMENTS, ['update', 'e1', { link: 'fumble://note/n1' }]);
    await settle();

    expect(assistant.received).toEqual([
      ['create', 'e1', sheet],
      ['update', 'e1', { link: 'fumble://note/n1' }],
    ]);
    expect(owner.received).toEqual([
      ['create', 'e1', sheet],
      ['update', 'e1', { link: null }],
    ]);
    expect(other.received).toEqual([
      ['create', 'e1', { ...sheet, link: null }],
      ['update', 'e1', { link: null }],
    ]);
  });

  test('players see links to elements only while the element is shown to them', async () => {
    const gm = await connect(Permission.Gamemaster, gmId);
    const player = await connect(Permission.Player);
    const settle = () => Bun.sleep(100);
    const link = `http://localhost/room/${roomId}/scene/${sceneId}?element=target`;
    const linking = element('token', { id: 'e2', link });

    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'target', element('gm', { id: 'target' })]);
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e2', linking]);
    await settle();
    expect(player.received).toEqual([['create', 'e2', { ...linking, link: null }]]);

    gm.client.emit(WebsocketEvents.ELEMENTS, [
      'update',
      'target',
      { customData: { layerId: 'token' } },
    ]);
    await settle();
    expect(player.received.at(-1)).toEqual(['update', 'e2', { link }]);

    gm.client.emit(WebsocketEvents.ELEMENTS, ['delete', 'target']);
    await settle();
    expect(player.received.at(-1)).toEqual(['update', 'e2', { link: null }]);
  });

  test('character links follow the character to its new owner', async () => {
    const gm = await connect(Permission.Gamemaster, gmId);
    const ownerId = crypto.randomUUID();
    const owner = await connect(Permission.Player, ownerId);
    const heirId = crypto.randomUUID();
    const heir = await connect(Permission.Player, heirId);
    const characterId = crypto.randomUUID();
    db.query(
      `INSERT INTO character (id, room_id, player_id, filePath) VALUES (?, ?, ?, '/c1.json')`,
    ).run(characterId, roomId, ownerId);
    const link = `fumble://character/${characterId}`;
    gm.client.emit(WebsocketEvents.ELEMENTS, ['create', 'e1', element('token', { link })]);
    await Bun.sleep(100);

    db.query(`UPDATE character SET player_id = ? WHERE id = ?`).run(heirId, characterId);
    resendCharacterLinks(roomId);
    await Bun.sleep(100);

    expect(owner.received.at(-1)).toEqual(['update', 'e1', { link: null }]);
    expect(heir.received.at(-1)).toEqual(['update', 'e1', { link }]);
  });
});
