import { treaty } from '@elysiajs/eden';
import {
  type BoardChangeResult,
  BoardLayer,
  type BoardPresence,
  type BoardRejection,
  Permission,
  RolePermission,
  TOKEN_TYPE,
  WebsocketEvents,
} from '@fumblevtt/shared';
import {
  asAssetId,
  asElementId,
  type ChangeOperation,
  type ChangeSet,
  type DocumentSnapshot,
  SETTINGS_ID,
} from '@drawback/core';
import { PlayerAuthentication } from '@server/auth/player';
import { PermissionService } from '@server/modules/permission/service';
import { _clearRoomStateForTesting } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import {
  boardElement,
  changeSet,
  cleanupTestStorage,
  cookieAuth,
  copyTestSceneToStorage,
  createRoomFixture,
  getTestDatabase,
  initSocketServerForTests,
  playerCookie,
  type TestSocketServer,
  waitFor,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { existsSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { io as ioClient, type Socket } from 'socket.io-client';
import { BoardAssets } from './assets';
import { BoardAssetsController } from './index';
import { SceneHosts } from './scene-host';

const db = getTestDatabase();
const api = treaty(new Elysia().use(BoardAssetsController));
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8,
]);

const pngChunk = (type: string, data: Uint8Array) => {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 'ascii');
  chunk.set(data, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
};

const gradientPng = (size: number) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const stride = 1 + size * 3;
  const rows = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      rows.set([(x * 4) % 256, (y * 4) % 256, (x * y) % 256], y * stride + 1 + x * 3);
    }
  }
  return Buffer.concat([
    PNG.subarray(0, 8),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', new Uint8Array()),
  ]);
};

let server: TestSocketServer;
let roomId: string;
let sceneId: string;
let gmId: string;
const clients: Socket[] = [];

type Peer = { client: Socket; userId: string; token: string };

beforeAll(async () => {
  server = await initSocketServerForTests();
});
afterAll(() => server.cleanup());

beforeEach(async () => {
  ({ roomId, sceneId, ownerId: gmId } = createRoomFixture(db));
  await copyTestSceneToStorage(roomId, sceneId);
});

afterEach(() => {
  for (const client of clients.splice(0)) client.disconnect();
  SocketStore.sockets = {};
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  PermissionService.clearCache();
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

async function join(role: Permission, userId: string = crypto.randomUUID()): Promise<Peer> {
  if (userId !== gmId) {
    db.query(
      `INSERT INTO player (id, room_id, scene_id, active_scene_id, name, permission) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(userId, roomId, sceneId, sceneId, role, role);
  }
  const token = await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role });
  const client = ioClient(`http://localhost:${server.port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(client);
  await waitFor(client, 'connect');
  await new Promise((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, resolve));
  return { client, userId, token };
}

const send = (peer: Peer, ops: readonly ChangeOperation[]) =>
  new Promise<BoardChangeResult>((resolve) =>
    peer.client.emit(WebsocketEvents.BOARD_CHANGES, changeSet(ops), resolve),
  );

const put = (id: string, overrides: Parameters<typeof boardElement>[1] = {}): ChangeOperation => ({
  op: 'put',
  record: boardElement(id, overrides),
});

const patch = (id: string, set: Record<string, unknown>): ChangeOperation => ({
  op: 'patch',
  kind: 'element',
  id,
  set: set as never,
});

function collect<T>(client: Socket, event: string) {
  const received: T[] = [];
  client.on(event, (payload: T) => received.push(payload));
  return received;
}

const opsOf = (changes: ChangeSet[]) =>
  changes.flatMap((change) =>
    change.ops.map((op) => `${op.op}:${String(op.op === 'put' ? op.record.id : op.id)}`),
  );

const host = () => {
  const loaded = SceneHosts.loaded(roomId, sceneId);
  if (!loaded) throw new Error('scene not loaded');
  return loaded;
};

const resync = (peer: Peer) =>
  new Promise<DocumentSnapshot | null>((resolve) =>
    peer.client.emit(WebsocketEvents.BOARD_RESYNC, resolve),
  );

describe('board changes', () => {
  test('admins edit everything; players their own drawings; viewers nothing', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const viewer = await join(Permission.Viewer);

    expect(await send(gm, [put('gm-drawing')])).toEqual({ ok: true });
    expect(await send(player, [put('mine', { owner: player.userId })])).toEqual({ ok: true });
    expect(await send(player, [patch('mine', { w: 300 })])).toEqual({ ok: true });
    expect((await send(player, [patch('gm-drawing', { x: 9 })])).ok).toBe(false);
    expect((await send(player, [put('forged', { owner: gm.userId })])).ok).toBe(false);
    expect((await send(viewer, [put('v', { owner: viewer.userId })])).ok).toBe(false);
    expect(await send(gm, [patch('mine', { x: 50 })])).toEqual({ ok: true });
    expect(host().editor.elements.get(asElementId('mine'))).toMatchObject({ x: 50, w: 300 });
  });

  test('a rejected change comes back with the records as the sender may see them', async () => {
    await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    host().editor.elements.create({
      type: 'core.rectangle',
      id: asElementId('theirs'),
      layerId: BoardLayer.Token,
      x: 1,
      y: 2,
      w: 3,
      h: 4,
    });
    const rejection = waitFor<BoardRejection>(player.client, WebsocketEvents.BOARD_REJECTED);
    await send(player, [patch('theirs', { x: 500 }), put('secret', { layerId: BoardLayer.GM })]);

    const { correction, reason } = await rejection;
    expect(reason).toMatch(/core\.(move|create)/);
    expect(correction.ops).toEqual([
      { op: 'put', record: expect.objectContaining({ id: 'theirs', x: 1 }) },
      { op: 'delete', kind: 'element', id: 'secret' },
    ]);
  });

  test('players never see the GM layer, and see elements once they leave it', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const received = collect<ChangeSet>(player.client, WebsocketEvents.BOARD_CHANGES);

    await send(gm, [put('hidden', { layerId: BoardLayer.GM })]);
    await send(gm, [patch('hidden', { x: 10 })]);
    await Bun.sleep(50);
    expect(opsOf(received)).toEqual([]);
    expect((await resync(player))?.records.map((record) => record.id)).not.toContain('hidden');

    await send(gm, [patch('hidden', { layerId: BoardLayer.Token })]);
    await send(gm, [patch('hidden', { layerId: BoardLayer.GM })]);
    await Bun.sleep(50);
    expect(opsOf(received)).toEqual(['put:hidden', 'delete:hidden']);
  });

  test('the sender gets an ack, not its own change', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const other = await join(Permission.Assistant);
    const own = collect<ChangeSet>(gm.client, WebsocketEvents.BOARD_CHANGES);
    const theirs = waitFor<ChangeSet>(other.client, WebsocketEvents.BOARD_CHANGES);
    await send(gm, [put('a')]);
    expect(opsOf([await theirs])).toEqual(['put:a']);
    await Bun.sleep(50);
    expect(own).toEqual([]);
  });

  test('tokens: only admins place them; their owner only moves them', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const token = (owner: string) =>
      put('token', {
        type: TOKEN_TYPE,
        owner,
        props: {
          templateId: null,
          appearance: {
            name: 'Hero',
            crop: { x: 0.5, y: 0.5, zoom: 1 },
            ringColor: 'red',
            ringWidth: 4,
          },
        },
      });

    expect((await send(player, [token(player.userId)])).ok).toBe(false);
    expect(await send(gm, [token(player.userId)])).toEqual({ ok: true });
    expect(await send(player, [patch('token', { x: 70, y: 80 })])).toEqual({ ok: true });
    expect((await send(player, [patch('token', { w: 200 })])).ok).toBe(false);
    expect((await send(player, [patch('token', { layerId: BoardLayer.Background })])).ok).toBe(
      false,
    );
  });

  test('grid and background are admin only', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const grid = (visible: boolean): ChangeOperation => ({
      op: 'patch',
      kind: 'settings',
      id: SETTINGS_ID,
      set: { 'grid.visible': visible },
    });

    expect((await send(player, [grid(true)])).ok).toBe(false);
    expect(await send(gm, [grid(true)])).toEqual({ ok: true });
    expect(host().editor.grid.get().visible).toBe(true);
  });

  test('scenes persist and reload', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    await send(gm, [put('kept', { x: 42 })]);
    await new Promise((resolve) => gm.client.emit(WebsocketEvents.SCENE_SAVE, resolve));
    SceneHosts._clearForTesting();

    const reloaded = await SceneHosts.load(roomId, sceneId);
    expect(reloaded.editor.elements.get(asElementId('kept'))?.x).toBe(42);
    expect(reloaded.editor.layers.list().map((layer) => String(layer.id))).toEqual([
      'background',
      'gm',
      'token',
    ]);
  });
});

describe('presence, previews and pings', () => {
  test('cursors of roles without ShowPointer are dropped, names are kept', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const viewer = await join(Permission.Viewer);
    const presence = waitFor<BoardPresence>(gm.client, WebsocketEvents.BOARD_PRESENCE);
    viewer.client.emit(WebsocketEvents.BOARD_PRESENCE, { cursor: { x: 1, y: 2 }, name: 'V' });
    expect(await presence).toMatchObject({ userId: viewer.userId, state: { name: 'V' } });
    expect((await presence).state).not.toHaveProperty('cursor');
  });

  test('peers who join later receive the names already sent', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    gm.client.emit(WebsocketEvents.BOARD_PRESENCE, {
      name: 'GM',
      color: 'red',
      cursor: { x: 1, y: 2 },
    });
    await Bun.sleep(50);
    const late = await join(Permission.Player);
    const presence = waitFor<BoardPresence>(late.client, WebsocketEvents.BOARD_PRESENCE);
    await resync(late);
    expect(await presence).toMatchObject({
      userId: gmId,
      state: { name: 'GM', color: 'red', cursor: { x: 1, y: 2 } },
    });
  });

  test('presence never reaches the other tabs of its sender', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const otherTab = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const own = collect<BoardPresence>(otherTab.client, WebsocketEvents.BOARD_PRESENCE);
    const presence = waitFor<BoardPresence>(player.client, WebsocketEvents.BOARD_PRESENCE);
    gm.client.emit(WebsocketEvents.BOARD_PRESENCE, { cursor: { x: 1, y: 2 } });
    await presence;
    await resync(otherTab);
    expect(own).toEqual([]);
  });

  test('a leaving peer clears its presence for the others', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const left = waitFor<BoardPresence>(gm.client, WebsocketEvents.BOARD_PRESENCE);
    player.client.disconnect();
    expect(await left).toMatchObject({ userId: player.userId, state: null });
  });

  test('previews of hidden elements never reach players', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    await send(gm, [put('hidden', { layerId: BoardLayer.GM }), put('shown')]);
    const previews = collect<{ preview: { patches: Record<string, unknown> } }>(
      player.client,
      WebsocketEvents.BOARD_PREVIEW,
    );
    const preview = (patches: Record<string, unknown>) => ({
      previewId: crypto.randomUUID(),
      kind: 'move',
      patches,
      creations: [],
      done: false,
    });
    gm.client.emit(WebsocketEvents.BOARD_PREVIEW, preview({ hidden: { x: 5 } }));
    gm.client.emit(WebsocketEvents.BOARD_PREVIEW, preview({ hidden: { x: 6 }, shown: { x: 6 } }));
    await Bun.sleep(80);
    expect(previews.map((entry) => Object.keys(entry.preview.patches))).toEqual([['shown']]);
  });

  test('pings need the Ping permission', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    PermissionService.set(roomId, { [Permission.Player]: { [RolePermission.Ping]: false } });
    const pings = collect<unknown>(gm.client, WebsocketEvents.BOARD_PING);
    player.client.emit(WebsocketEvents.BOARD_PING, [1, 2]);
    const fromGm = waitFor<unknown>(player.client, WebsocketEvents.BOARD_PING);
    gm.client.emit(WebsocketEvents.BOARD_PING, [3, 4]);
    expect(await fromGm).toEqual([gmId, 3, 4]);
    expect(pings).toEqual([]);
  });
});

describe('board assets', () => {
  const upload = (token: string, bytes: Uint8Array = PNG) =>
    api
      .rooms({ id: roomId })
      ['board-assets'].post(
        { file: new File([bytes], 'map.png', { type: 'image/png' }) },
        { headers: { cookie: playerCookie(token) } },
      );
  const fetchFile = (token: string, file: string) =>
    api
      .rooms({ id: roomId })
      ['board-assets']({ file })
      .get({ headers: { cookie: playerCookie(token) } });

  test('only admins upload, and only images', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    expect((await upload(player.token)).status).toBe(403);
    const { status, data } = await upload(gm.token);
    expect(status).toBe(200);
    expect(data?.src).toMatch(new RegExp(`^/api/rooms/${roomId}/board-assets/[a-f0-9]{64}\\.png$`));
    const text = await api
      .rooms({ id: roomId })
      ['board-assets'].post(
        { file: new File(['<svg/>'], 'x.png', { type: 'image/png' }) },
        { headers: { cookie: playerCookie(gm.token) } },
      );
    expect(text.status).toBe(400);
  });

  test('players fetch an image only while it is outside the GM layer', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const { data } = await upload(gm.token);
    const src = data?.src ?? '';
    const file = src.split('/').at(-1) ?? '';
    const asset = asAssetId('map-asset');
    await send(gm, [
      { op: 'put', record: { kind: 'asset', id: asset, type: 'image', status: 'ready', src } },
      put('map', {
        type: 'core.image',
        layerId: BoardLayer.GM,
        props: { assetId: asset, naturalWidth: 4, naturalHeight: 4 },
      }),
    ]);
    const fetchAs = (token: string) =>
      api
        .rooms({ id: roomId })
        ['board-assets']({ file })
        .get({ headers: { cookie: playerCookie(token) } });

    expect((await fetchAs(gm.token)).status).toBe(200);
    expect((await fetchAs(player.token)).status).toBe(404);
    await send(gm, [patch('map', { layerId: BoardLayer.Background })]);
    expect((await fetchAs(player.token)).status).toBe(200);
  });

  test('serves a webp rendition beside the stored png', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const png = gradientPng(64);
    const { data } = await upload(gm.token, png);
    const hash = data?.hash ?? '';
    expect(data?.src.endsWith(`${hash}.png`)).toBe(true);

    const webp = await fetchFile(gm.token, `${hash}.webp`);
    expect(webp.status).toBe(200);
    expect(webp.response.headers.get('content-type')).toStartWith('image/webp');
    expect(existsSync(BoardAssets.path(roomId, `${hash}.png`))).toBe(true);
    expect(existsSync(BoardAssets.path(roomId, `${hash}.webp`))).toBe(true);

    const original = await fetchFile(gm.token, `${hash}.png`);
    expect(original.response.headers.get('content-type')).toStartWith('image/png');
  });

  test('falls back to the original when no webp can be made', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const { data } = await upload(gm.token);
    const hash = data?.hash ?? '';
    const webp = await fetchFile(gm.token, `${hash}.webp`);
    expect(webp.status).toBe(200);
    expect(webp.response.headers.get('content-type')).toStartWith('image/png');
    expect(existsSync(BoardAssets.path(roomId, `${hash}.webp`))).toBe(false);
  });

  test('players read the webp rendition of a visible asset', async () => {
    const gm = await join(Permission.Gamemaster, gmId);
    const player = await join(Permission.Player);
    const { data } = await upload(gm.token, gradientPng(48));
    const src = data?.src ?? '';
    const webp = `${data?.hash ?? ''}.webp`;
    const asset = asAssetId('webp-asset');
    await send(gm, [
      { op: 'put', record: { kind: 'asset', id: asset, type: 'image', status: 'ready', src } },
      put('webp-map', {
        type: 'core.image',
        layerId: BoardLayer.GM,
        props: { assetId: asset, naturalWidth: 48, naturalHeight: 48 },
      }),
    ]);
    expect((await fetchFile(player.token, webp)).status).toBe(404);
    await send(gm, [patch('webp-map', { layerId: BoardLayer.Background })]);
    expect((await fetchFile(player.token, webp)).status).toBe(200);
  });
});
