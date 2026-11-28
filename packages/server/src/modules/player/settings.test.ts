import { treaty } from '@elysiajs/eden';
import { Permission, RolePermission } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { createRoomFixture, getTestDatabase, playerCookie } from '@server/test/helpers';
import { existsSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { PermissionService } from '../permission/service';
import { PlayersController } from './index';
import { PlayerService } from './service';

const db = getTestDatabase();
const app = new Elysia({ prefix: '/api' }).use(PlayersController);
const api = treaty(app).api;

let roomId: string;
let playerId: string;
let headers: { cookie: string };

beforeEach(async () => {
  ({ roomId } = createRoomFixture(db));
  playerId = crypto.randomUUID();
  db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, 'Alice', ?)`).run(
    playerId,
    roomId,
    Permission.Player,
  );
  const token = await PlayerAuthentication.signAccessToken({
    userId: playerId,
    roomId,
    name: 'Alice',
    role: Permission.Player,
  });
  headers = { cookie: playerCookie(token) };
});

afterEach(() => rmSync(STORAGE.getRoomRoot(roomId), { recursive: true, force: true }));

test('a player sets their alias and color, and clears them again', async () => {
  const me = api.rooms({ id: roomId }).players.me;

  const set = await me.patch({ alias: '  Gimli ', color: '#2E7D32' }, { headers });
  expect(set.status).toBe(200);
  expect(PlayerService.get({ userId: playerId, roomId })).toMatchObject({
    name: 'Alice',
    alias: 'Gimli',
    color: '#2e7d32',
  });

  // Left out stays; null goes back to the name and the color from it.
  await me.patch({ alias: null }, { headers });
  expect(PlayerService.get({ userId: playerId, roomId })).toMatchObject({
    alias: null,
    color: '#2e7d32',
  });
  await me.patch({ color: null }, { headers });
  expect(PlayerService.get({ userId: playerId, roomId })?.color).toBeNull();
});

test('colors are hex, rgb or hsl, stored as written', async () => {
  const me = api.rooms({ id: roomId }).players.me;
  for (const [color, stored] of [
    ['#2E7D32', '#2e7d32'],
    ['rgb(46,125, 50)', 'rgb(46, 125, 50)'],
    ['hsl(123.4deg, 46%, 33.5%)', 'hsl(123.4, 46%, 33.5%)'],
  ]) {
    const { data } = await me.patch({ color }, { headers });
    expect(data?.color).toBe(stored);
  }
  for (const color of ['forest', '#fff', 'rgb(256, 0, 0)', 'hsl(10, 120%, 5%)', 'red; x: url(y)']) {
    expect((await me.patch({ color }, { headers })).status).toBe(400);
  }
});

test('a player sets their image, which replaces the one before, and removes it', async () => {
  const avatar = api.rooms({ id: roomId }).players.me.avatar;
  // PNG signature plus a distinguishing byte.
  const png = (byte: number) =>
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, byte])], 'me.png', { type: 'image/png' });

  const first = await avatar.put({ image: png(1) }, { headers });
  expect(first.status).toBe(200);
  const firstUrl = first.data?.avatarUrl;
  expect(firstUrl).toStartWith(`/api/rooms/${roomId}/avatars/`);
  const firstFile = STORAGE.getAvatarPath(roomId, firstUrl!.split('/').pop()!);
  expect(existsSync(firstFile)).toBe(true);

  const second = await avatar.put({ image: png(2) }, { headers });
  expect(second.data?.avatarUrl).not.toBe(firstUrl);
  expect(existsSync(firstFile)).toBe(false);

  const removed = await avatar.delete(undefined, { headers });
  expect(removed.data?.avatarUrl).toBeNull();
  expect(existsSync(STORAGE.getAvatarPath(roomId, second.data!.avatarUrl!.split('/').pop()!))).toBe(
    false,
  );
});

test('the original image and its crop are kept with the image, so it can be cropped again', async () => {
  const avatar = api.rooms({ id: roomId }).players.me.avatar;
  const png = (byte: number) =>
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, byte])], 'me.png', { type: 'image/png' });
  const crop = { x: 0.25, y: 1, zoom: 2 };

  const { data } = await avatar.put({ image: png(1), source: png(2), crop }, { headers });
  expect(data?.avatarCrop).toEqual(crop);
  const sourceUrl = data?.avatarSourceUrl;
  expect(sourceUrl).toStartWith(`/api/rooms/${roomId}/avatars/`);
  expect(sourceUrl).not.toBe(data?.avatarUrl);
  const sourceFile = STORAGE.getAvatarPath(roomId, sourceUrl!.split('/').pop()!);
  expect(existsSync(sourceFile)).toBe(true);

  const removed = await avatar.delete(undefined, { headers });
  expect(removed.data).toMatchObject({ avatarUrl: null, avatarSourceUrl: null, avatarCrop: null });
  expect(existsSync(sourceFile)).toBe(false);
});

test('a crop outside the image is refused', async () => {
  const image = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'me.png', {
    type: 'image/png',
  });
  const { status } = await api
    .rooms({ id: roomId })
    .players.me.avatar.put({ image, source: image, crop: { x: 2, y: 0, zoom: 1 } }, { headers });
  expect(status).toBe(422);
});

test('a JPEG, as a camera or phone takes it, is stored and shown as one', async () => {
  // The smallest valid JPEG: a 1x1 pixel.
  const jpeg = Uint8Array.from(
    atob(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    ),
    (c) => c.charCodeAt(0),
  );
  // Whatever type the upload claims: browsers send none, or a generic one, for some files.
  for (const type of ['image/jpeg', 'image/pjpeg', '', 'application/octet-stream']) {
    const image = new File([jpeg], 'photo.JPG', { type });
    const { status, data } = await api
      .rooms({ id: roomId })
      .players.me.avatar.put({ image }, { headers });
    expect(status).toBe(200);
    expect(data?.avatarUrl).toEndWith('.jpg');

    const served = await app.handle(new Request(`http://localhost${data!.avatarUrl}`, { headers }));
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(jpeg);
  }
});

test("a room's images are only for whoever may see the room", async () => {
  const { data } = await api.rooms({ id: roomId }).players.me.avatar.put(
    {
      image: new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'a.png', { type: 'image/png' }),
    },
    { headers },
  );
  const response = await app.handle(new Request(`http://localhost${data!.avatarUrl}`));
  expect(response.status).toBe(401);
});

test('only images, whatever the upload claims', async () => {
  const html = new File(['<script>alert(1)</script>'], 'me.png', { type: 'image/png' });
  const { status } = await api
    .rooms({ id: roomId })
    .players.me.avatar.put({ image: html }, { headers });
  expect(status).toBe(400);
});

test('viewers cannot edit their own settings by default', async () => {
  const viewer = await addUser('Viewer', Permission.Viewer);
  const me = api.rooms({ id: roomId }).players.me;

  expect((await me.patch({ alias: 'A new name' }, { headers: viewer.headers })).status).toBe(403);
  expect((await me.avatar.put({ image: png }, { headers: viewer.headers })).status).toBe(403);
  expect((await me.avatar.delete(undefined, { headers: viewer.headers })).status).toBe(403);
  expect(PlayerService.get({ userId: viewer.userId, roomId })).toMatchObject({
    alias: null,
    color: null,
    avatarUrl: null,
  });
});

test('a gamemaster can grant settings access to viewers', async () => {
  const viewer = await addUser('Viewer', Permission.Viewer);
  PermissionService.set(roomId, {
    [Permission.Viewer]: { [RolePermission.ManageSettings]: true },
  });

  const { status } = await api
    .rooms({ id: roomId })
    .players.me.patch({ alias: 'A new name' }, { headers: viewer.headers });
  expect(status).toBe(200);
  expect(PlayerService.get({ userId: viewer.userId, roomId })?.alias).toBe('A new name');
});

test('managing users does not bypass permission to edit your own settings', async () => {
  const viewer = await addUser('Viewer', Permission.Viewer);
  PermissionService.set(roomId, {
    [Permission.Viewer]: { [RolePermission.ManageUsers]: true },
  });

  const ownSettings = api.rooms({ id: roomId }).users({ userId: viewer.userId });
  expect(
    (await ownSettings.settings.patch({ color: '#2e7d32' }, { headers: viewer.headers })).status,
  ).toBe(403);
});

async function addUser(name: string, permission: Permission) {
  const userId = crypto.randomUUID();
  db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)`).run(
    userId,
    roomId,
    name,
    permission,
  );
  const token = await PlayerAuthentication.signAccessToken({
    userId,
    roomId,
    name,
    role: permission,
  });
  return { userId, headers: { cookie: playerCookie(token) } };
}

const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1])], 'a.png', { type: 'image/png' });

test("a gamemaster sets another player's color and image, and clears them again", async () => {
  const gm = await addUser('Gandalf', Permission.Gamemaster);
  const alice = api.rooms({ id: roomId }).users({ userId: playerId });

  const colored = await alice.settings.patch({ color: '#2E7D32' }, { headers: gm.headers });
  expect(colored.status).toBe(200);
  expect(colored.data?.color).toBe('#2e7d32');

  const pictured = await alice.avatar.put({ image: png }, { headers: gm.headers });
  expect(pictured.status).toBe(200);
  expect(pictured.data?.avatarUrl).toStartWith(`/api/rooms/${roomId}/avatars/`);

  await alice.settings.patch({ color: null }, { headers: gm.headers });
  await alice.avatar.delete(undefined, { headers: gm.headers });
  expect(PlayerService.get({ userId: playerId, roomId })).toMatchObject({
    color: null,
    avatarUrl: null,
  });
});

test("players may not change others' color or image", async () => {
  const bob = await addUser('Bob', Permission.Player);
  const other = api.rooms({ id: roomId }).users({ userId: bob.userId });

  expect((await other.settings.patch({ color: '#2e7d32' }, { headers })).status).toBe(403);
  expect((await other.avatar.put({ image: png }, { headers })).status).toBe(403);
  expect((await other.avatar.delete(undefined, { headers })).status).toBe(403);
  expect(PlayerService.get({ userId: bob.userId, roomId })?.color).toBeNull();
});

test('assistants change players, but not gamemasters', async () => {
  const assistant = await addUser('Samwise', Permission.Assistant);
  const gm = await addUser('Gandalf', Permission.Gamemaster);
  const users = api.rooms({ id: roomId }).users;

  const player = await users({ userId: playerId }).settings.patch(
    { color: '#2e7d32' },
    { headers: assistant.headers },
  );
  expect(player.status).toBe(200);

  const gamemaster = users({ userId: gm.userId });
  const options = { headers: assistant.headers };
  expect((await gamemaster.settings.patch({ color: '#2e7d32' }, options)).status).toBe(403);
  expect((await gamemaster.avatar.put({ image: png }, options)).status).toBe(403);
  expect((await gamemaster.avatar.delete(undefined, options)).status).toBe(403);
});
