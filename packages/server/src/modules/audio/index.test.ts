import { SceneHosts } from '@server/board/scene-host';
import { treaty } from '@elysiajs/eden';
import {
  type AudioAction,
  type AudioPlayback,
  Permission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { Trash } from '@server/storage/trash';
import { _clearAudioStateForTesting, AudioStore } from '@server/store/audio';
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
  playerCookie,
} from '@server/test/helpers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { io as ioClient, type Socket } from 'socket.io-client';
import { SceneService } from '../scene/service';
import { AudioController } from './index';
import { AudioService } from './service';
import { AudioLibrary } from '@server/storage/audio-library';

const db = getTestDatabase();
const api = treaty(new Elysia({ prefix: '/api' }).use(AudioController)).api;

const MP3_HEADER = [0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64, 0, 0];
const mp3 = (name = 'Tavern Night.mp3') =>
  new File([new Uint8Array([...MP3_HEADER, ...Array.from({ length: 64 }, () => 7)])], name, {
    type: 'audio/mpeg',
  });

let socketServer: TestSocketServer;
let roomId: string;
let sceneId: string;
let gmId: string;
const clients: Socket[] = [];

async function member(permission: Permission, userId: string = crypto.randomUUID()) {
  if (userId !== gmId) {
    db.query(
      'INSERT INTO player (id, room_id, scene_id, name, permission) VALUES (?, ?, ?, ?, ?)',
    ).run(userId, roomId, sceneId, permission, permission);
  }
  const token = await PlayerAuthentication.signAccessToken({
    userId,
    roomId,
    name: permission,
    role: permission,
  });
  return { userId, token, headers: { cookie: playerCookie(token) } };
}

async function connect(token: string) {
  const client = ioClient(`http://localhost:${socketServer.port}`, {
    ...cookieAuth(token),
    transports: ['websocket'],
  });
  clients.push(client);
  await waitFor(client, 'connect');
  await new Promise<void>((resolve) => client.emit(WebsocketEvents.ROOM_JOIN, () => resolve()));
  return client;
}

const sync = (client: Socket) =>
  new Promise<AudioPlayback[]>((resolve) => client.emit(WebsocketEvents.AUDIO_SYNC, resolve));

async function upload(
  headers: { cookie: string },
  body: { parentPath?: string; file?: File } = {},
) {
  const { data, status } = await api
    .rooms({ id: roomId })
    .audio.post({ file: mp3(), ...body }, { headers });
  if (!data?.id) throw new Error(`Upload failed with ${status}`);
  return { ...data, id: data.id };
}

beforeAll(async () => {
  socketServer = await initSocketServerForTests();
});

afterAll(() => socketServer.cleanup());

beforeEach(async () => {
  ({ roomId, sceneId, ownerId: gmId } = createRoomFixture(db));
  await copyTestSceneToStorage(roomId, sceneId);
});

afterEach(() => {
  for (const client of clients.splice(0)) client.disconnect();
  SocketStore.sockets = {};
  _clearRoomStateForTesting();
  SceneHosts._clearForTesting();
  _clearAudioStateForTesting();
  Trash.clearForTesting();
  db.run('DELETE FROM scene_audio');
  db.run('DELETE FROM audio_track');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

describe('audio library', () => {
  test('uploads are plain audio files in folders; settings live with the track', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const track = await upload(headers);
    expect(track).toMatchObject({
      path: '/Tavern Night.mp3',
      name: 'Tavern Night',
      isFolder: false,
      track: { volume: 1, loop: true, duration: null, peaks: null },
    });
    expect(readFileSync(join(STORAGE.getAudioDir(roomId), 'Tavern Night.mp3'))).toEqual(
      Buffer.from(await mp3().arrayBuffer()),
    );

    const peaks = Array.from({ length: 200 }, (_, index) => index % 101);
    const { data: adjusted } = await audio({ trackId: track.id }).patch(
      { volume: 0.25, loop: false, duration: 95.5, peaks },
      { headers },
    );
    expect(adjusted?.track).toEqual({ volume: 0.25, loop: false, duration: 95.5, peaks });

    const { data: folder } = await audio.folders.post({ name: 'Taverns' }, { headers });
    expect(folder).toMatchObject({ path: '/Taverns', isFolder: true, track: null });
    await audio.move.post({ path: track.path, parentPath: '/Taverns' }, { headers });
    const { data: renamed } = await audio.rename.post(
      { path: '/Taverns/Tavern Night.mp3', name: 'Busy tavern' },
      { headers },
    );
    expect(renamed).toMatchObject({
      id: track.id,
      path: '/Taverns/Busy tavern.mp3',
      parentPath: '/Taverns',
      track: { volume: 0.25, loop: false, duration: 95.5 },
    });
    const second = await upload(headers, { parentPath: '/Taverns' });
    expect(second.parentPath).toBe('/Taverns');

    const listed = (await audio.get({ headers })).data ?? [];
    expect(listed.map((entry) => entry.path).toSorted()).toEqual([
      '/Taverns',
      '/Taverns/Busy tavern.mp3',
      '/Taverns/Tavern Night.mp3',
    ]);

    expect((await audio.delete({ path: '/Taverns' }, { headers })).status).toBe(200);
    expect((await audio.get({ headers })).data).toEqual([]);
    expect(readdirSync(STORAGE.getAudioDir(roomId))).toEqual([]);
  });

  test('audio files added to the folder by hand show up with default settings', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const folder = join(STORAGE.getAudioDir(roomId), 'Imported');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'Rain.ogg'), 'OggS');
    writeFileSync(join(folder, 'notes.txt'), 'not audio');

    const listed = (await api.rooms({ id: roomId }).audio.get({ headers })).data ?? [];
    expect(listed.map((entry) => entry.path).toSorted()).toEqual([
      '/Imported',
      '/Imported/Rain.ogg',
    ]);
    expect(listed.find((entry) => entry.name === 'Rain')?.track).toEqual({
      volume: 1,
      loop: true,
      duration: null,
      peaks: null,
    });
  });

  test('a duplicate name in the same folder is refused, and the upload is not kept', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    await upload(headers);
    const { status } = await api.rooms({ id: roomId }).audio.post({ file: mp3() }, { headers });
    expect(status).toBe(400);
    expect(readdirSync(STORAGE.getAudioDir(roomId))).toEqual(['Tavern Night.mp3']);
  });

  test('refuses files that are not audio, whatever their name', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const fake = new File(['<html></html>'], 'song.mp3', { type: 'audio/mpeg' });
    const { status } = await api.rooms({ id: roomId }).audio.post({ file: fake }, { headers });
    expect(status).toBe(400);
    expect((await api.rooms({ id: roomId }).audio.get({ headers })).data).toEqual([]);
  });

  test('only gamemasters and assistants manage the library; every member may listen', async () => {
    const { headers: gmHeaders } = await member(Permission.Gamemaster, gmId);
    const track = await upload(gmHeaders);
    for (const permission of [Permission.Assistant, Permission.Player, Permission.Viewer]) {
      const { headers } = await member(permission);
      const audio = api.rooms({ id: roomId }).audio;
      const expected = permission === Permission.Assistant ? 200 : 403;
      expect((await audio.get({ headers })).status).toBe(expected);
      expect((await audio.folders.post({ name: permission }, { headers })).status).toBe(expected);
      expect((await audio({ trackId: track.id }).patch({ volume: 0.5 }, { headers })).status).toBe(
        expected,
      );

      const file = await audio({ trackId: track.id }).file.get({
        headers: { ...headers, range: 'bytes=0-3' },
      });
      expect(file.status).toBe(206);
      expect(file.response.headers.get('content-type')).toBe('audio/mpeg');
      expect(file.response.headers.get('content-range')).toBe('bytes 0-3/80');
    }
    const outsider = api.rooms({ id: crypto.randomUUID() }).audio({ trackId: track.id }).file;
    expect((await outsider.get({ headers: gmHeaders })).status).toBe(401);
    expect((await api.rooms({ id: roomId }).audio({ trackId: track.id }).file.get()).status).toBe(
      401,
    );
  });
});

describe('room playback', () => {
  test('the gamemaster plays, pauses and stops a track for everyone in the room', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const track = await upload(gm.headers);
    const gmClient = await connect(gm.token);
    const playerClient = await connect((await member(Permission.Player)).token);

    const started = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play', track.id]);
    expect(await started).toEqual([
      {
        trackId: track.id,
        volume: 1,
        loop: true,
        paused: false,
        position: expect.any(Number),
        sceneId: null,
      },
    ]);

    const paused = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['pause', track.id]);
    expect((await paused)[0]?.paused).toBe(true);

    const latecomer = await connect((await member(Permission.Viewer)).token);
    expect(await sync(latecomer)).toEqual([
      {
        trackId: track.id,
        volume: 1,
        loop: true,
        paused: true,
        position: expect.any(Number),
        sceneId: null,
      },
    ]);

    const quieter = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    await api
      .rooms({ id: roomId })
      .audio({ trackId: track.id })
      .patch({ volume: 0.3 }, { headers: gm.headers });
    expect((await quieter)[0]?.volume).toBe(0.3);

    const stopped = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['stopAll']);
    expect(await stopped).toEqual([]);
  });

  test('players cannot control playback, and malformed actions are ignored', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const track = await upload(gm.headers);
    const gmClient = await connect(gm.token);
    const playerClient = await connect((await member(Permission.Player)).token);

    playerClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play', track.id]);
    expect(await sync(playerClient)).toEqual([]);

    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play'] as never);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play', 'missing']);
    expect(await sync(gmClient)).toEqual([]);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play', track.id]);
    expect(await sync(gmClient)).toHaveLength(1);
  });

  test('playing once restarts a track without its loop, and keeps the track looping', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const track = await upload(gm.headers);
    const gmClient = await connect(gm.token);
    const playerClient = await connect((await member(Permission.Player)).token);

    const once = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['playOnce', track.id]);
    expect((await once)[0]).toMatchObject({ loop: false, paused: false });
    expect(AudioLibrary.find(roomId, track.id)?.loop).toBe(true);
  });

  test('deleting a playing track stops it for everyone', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const track = await upload(gm.headers);
    const gmClient = await connect(gm.token);
    const playerClient = await connect((await member(Permission.Player)).token);
    const started = waitFor(playerClient, WebsocketEvents.AUDIO_STATE);
    gmClient.emit(WebsocketEvents.AUDIO_CONTROL, ['play', track.id]);
    await started;

    const stopped = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    const refresh = waitFor(gmClient, WebsocketEvents.AUDIO_LIBRARY_UPDATE);
    await api.rooms({ id: roomId }).audio.delete({ path: track.path }, { headers: gm.headers });
    expect(await stopped).toEqual([]);
    await refresh;
  });
});

describe('scene audio', () => {
  test("a scene's tracks play while someone is in it, and stop once nobody is", async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const shared = await upload(headers);
    const combat = await upload(headers, { file: mp3('Combat.mp3') });
    const market = await upload(headers, { file: mp3('Market.mp3') });
    const global = await upload(headers, { file: mp3('Global.mp3') });
    const battle = crypto.randomUUID();
    SceneService.create({ roomId, sceneId: battle, name: 'Battle' });
    const scenes = api.rooms({ id: roomId }).audio.scenes;

    const { data: linked } = await scenes({ sceneId: battle }).put(
      { trackIds: [shared.id, combat.id] },
      { headers },
    );
    expect(linked?.map((track) => track.trackId)).toEqual([shared.id, combat.id]);
    expect((await scenes({ sceneId: battle }).get({ headers })).data).toEqual(linked);
    await scenes({ sceneId }).put({ trackIds: [market.id, shared.id] }, { headers });
    AudioService.control(roomId, ['play', global.id]);
    const playing = () =>
      AudioStore.snapshot(roomId)
        .map((track) => track.trackId)
        .toSorted();

    // Nobody is in a scene yet, so only the room-wide track plays.
    expect(playing()).toEqual([global.id]);
    const player = await connect((await member(Permission.Player)).token);
    expect(playing()).toEqual([market.id, shared.id, global.id].toSorted());
    expect((await sync(player)).find((track) => track.trackId === global.id)?.sceneId).toBeNull();

    await SceneService.activate({ roomId, sceneId: battle });
    expect(playing()).toEqual([shared.id, combat.id, global.id].toSorted());
    expect(AudioStore.snapshot(roomId)).toContainEqual(
      expect.objectContaining({ trackId: shared.id, sceneId: battle }),
    );

    player.disconnect();
    // The server notices the disconnect a moment later.
    for (let tries = 0; tries < 50 && playing().length > 1; tries++) await Bun.sleep(10);
    expect(playing()).toEqual([global.id]);
  });

  test('a scene track the gamemaster paused or stopped is not started by opening the scene, even after a restart', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const paused = await upload(headers);
    const stopped = await upload(headers, { file: mp3('Stopped.mp3') });
    await api
      .rooms({ id: roomId })
      .audio.scenes({ sceneId })
      .put({ trackIds: [paused.id, stopped.id] }, { headers });
    const player = (await member(Permission.Player)).token;
    const tracks = () =>
      AudioStore.snapshot(roomId).map(({ trackId, paused }) => ({ trackId, paused }));

    const first = await connect(player);
    AudioService.control(roomId, ['pause', paused.id], sceneId);
    AudioService.control(roomId, ['stop', stopped.id], sceneId);
    first.disconnect();
    for (let tries = 0; tries < 50 && SocketStore.getRoomSockets(roomId).length; tries++) {
      await Bun.sleep(10);
    }
    await connect(player);
    expect(tracks()).toEqual([{ trackId: paused.id, paused: true }]);

    // Kept with the scene's audio, so a restart does not start them either.
    _clearAudioStateForTesting();
    AudioService.followScenes(roomId, sceneId);
    expect(tracks()).toEqual([]);

    AudioService.control(roomId, ['play', stopped.id], sceneId);
    expect(tracks()).toContainEqual({ trackId: stopped.id, paused: false });
  });

  test('removing a playing or paused track from the scene stops it for everyone', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const playing = await upload(gm.headers);
    const paused = await upload(gm.headers, { file: mp3('Paused.mp3') });
    const kept = await upload(gm.headers, { file: mp3('Kept.mp3') });
    const scenes = api.rooms({ id: roomId }).audio.scenes;
    await scenes({ sceneId }).put(
      { trackIds: [playing.id, paused.id, kept.id] },
      { headers: gm.headers },
    );
    AudioService.control(roomId, ['play', playing.id], sceneId);
    AudioService.control(roomId, ['play', paused.id], sceneId);
    AudioService.control(roomId, ['pause', paused.id], sceneId);
    AudioService.control(roomId, ['play', kept.id], sceneId);
    const playerClient = await connect((await member(Permission.Player)).token);

    const stopped = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    await scenes({ sceneId }).put({ trackIds: [kept.id] }, { headers: gm.headers });
    expect((await stopped).map((track) => track.trackId)).toEqual([kept.id]);
  });

  describe('a track shared by two scenes', () => {
    async function sharedTrack() {
      const gm = await member(Permission.Gamemaster, gmId);
      const track = await upload(gm.headers);
      const crypt = crypto.randomUUID();
      SceneService.create({ roomId, sceneId: crypt, name: 'Crypt' });
      const scenes = api.rooms({ id: roomId }).audio.scenes;
      for (const id of [sceneId, crypt]) {
        await scenes({ sceneId: id }).put({ trackIds: [track.id] }, { headers: gm.headers });
      }
      const listen = async (id: string) => {
        const player = await member(Permission.Player);
        db.query('UPDATE player SET scene_id = ? WHERE id = ?').run(id, player.userId);
        return connect(player.token);
      };
      const playback = (id: string) =>
        AudioStore.snapshot(roomId).find((item) => item.sceneId === id);
      return { gm, track, crypt, scenes, listen, playback };
    }

    test('plays only in the scene someone is in', async () => {
      const { crypt, listen, playback } = await sharedTrack();
      await listen(sceneId);
      expect(playback(sceneId)).toMatchObject({ paused: false });
      expect(playback(crypt)).toBeUndefined();
    });

    test('is started, paused, sought and stopped in one scene without the other', async () => {
      const { gm, track, crypt, listen, playback } = await sharedTrack();
      const listener = await listen(sceneId);
      await listen(crypt);
      const gmClient = await connect(gm.token);
      const control = async (action: AudioAction, scene: string = crypt) => {
        const state = waitFor(listener, WebsocketEvents.AUDIO_STATE);
        gmClient.emit(WebsocketEvents.AUDIO_CONTROL, action, scene);
        await state;
      };

      await control(['pause', track.id]);
      expect(playback(crypt)?.paused).toBe(true);
      expect(playback(sceneId)?.paused).toBe(false);

      await control(['seek', track.id, 500]);
      expect(playback(crypt)?.position).toBe(500);
      expect(playback(sceneId)?.position).toBeLessThan(100);

      await control(['stop', track.id]);
      expect(playback(crypt)).toBeUndefined();
      expect(playback(sceneId)?.paused).toBe(false);

      await control(['stop', track.id], sceneId);
      await control(['play', track.id]);
      expect(playback(crypt)?.paused).toBe(false);
      expect(playback(sceneId)).toBeUndefined();
    });

    test('stopped in one scene still starts when the other is opened', async () => {
      const { track, crypt, listen, playback } = await sharedTrack();
      await listen(sceneId);
      AudioService.control(roomId, ['stop', track.id], sceneId);
      await listen(crypt);
      expect(playback(crypt)?.paused).toBe(false);
      await listen(sceneId);
      expect(playback(sceneId)).toBeUndefined();
    });

    test('has its own volume and loop in each scene', async () => {
      const { gm, track, crypt, scenes, listen, playback } = await sharedTrack();
      await listen(sceneId);
      await listen(crypt);
      const { headers } = gm;
      const { data } = await scenes({ sceneId: crypt })({ trackId: track.id }).patch(
        { volume: 0.2, loop: false },
        { headers },
      );
      expect(data).toEqual([{ trackId: track.id, volume: 0.2, loop: false }]);
      expect(playback(crypt)).toMatchObject({ volume: 0.2, loop: false });
      expect(playback(sceneId)).toMatchObject({ volume: 1, loop: true });

      await api
        .rooms({ id: roomId })
        .audio({ trackId: track.id })
        .patch({ volume: 0.6 }, { headers });
      expect(playback(sceneId)?.volume).toBe(1);

      await scenes({ sceneId: crypt }).put({ trackIds: [track.id] }, { headers });
      expect((await scenes({ sceneId: crypt }).get({ headers })).data).toEqual(data);
    });

    test('played for the whole room is separate from both', async () => {
      const { track, listen, playback } = await sharedTrack();
      await listen(sceneId);
      AudioService.control(roomId, ['play', track.id]);
      AudioService.control(roomId, ['stopAll']);
      expect(AudioStore.snapshot(roomId)).toHaveLength(1);
      expect(playback(sceneId)?.paused).toBe(false);
    });
  });

  test("only the room's tracks and scenes can be linked", async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const track = await upload(headers);
    const scenes = api.rooms({ id: roomId }).audio.scenes;

    const unknownTrack = await scenes({ sceneId }).put({ trackIds: ['nope'] }, { headers });
    expect(unknownTrack.status).toBe(404);
    const unknownScene = await scenes({ sceneId: crypto.randomUUID() }).put(
      { trackIds: [track.id] },
      { headers },
    );
    expect(unknownScene.status).toBe(404);
  });
});

describe('audio trash', () => {
  const listed = async (headers: { cookie: string }) =>
    ((await api.rooms({ id: roomId }).audio.get({ headers })).data ?? []).map(
      (entry) => entry.path,
    );

  test('deleting with a tab id moves a track to the trash and restoring brings it back with its id', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const folder = (await audio.folders.post({ name: 'Taverns' }, { headers })).data;
    const track = await upload(headers, { parentPath: folder?.path });

    const { data, status } = await audio.delete({ path: '/Taverns', tabId: 'tab' }, { headers });
    expect(status).toBe(200);
    expect(await listed(headers)).toEqual([]);
    expect(AudioLibrary.find(roomId, track.id)).toBeNull();
    expect(readdirSync(join(STORAGE.getAudioDir(roomId), '_trash'))).toHaveLength(1);

    const restored = await audio.restore.post({ trashId: data?.trashId ?? '' }, { headers });
    expect(restored.data).toMatchObject({ path: '/Taverns', isFolder: true });
    expect(await listed(headers)).toEqual(['/Taverns', '/Taverns/Tavern Night.mp3']);
    expect(AudioLibrary.find(roomId, track.id)).not.toBeNull();

    const again = await audio.restore.post({ trashId: data?.trashId ?? '' }, { headers });
    expect(again.status).toBe(404);
  });

  test('deleting without a tab id still removes permanently', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const track = await upload(headers);
    const { data } = await api
      .rooms({ id: roomId })
      .audio.delete({ path: track.path }, { headers });
    expect(data).toEqual({ trashId: null });
    expect(db.query('SELECT id FROM audio_track WHERE id = ?').get(track.id)).toBeNull();
    expect(readdirSync(STORAGE.getAudioDir(roomId))).toEqual([]);
  });

  test('a restored name that was taken meanwhile gets a copy suffix', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const track = await upload(headers);
    const { data } = await audio.delete({ path: track.path, tabId: 'tab' }, { headers });
    await upload(headers);
    const restored = await audio.restore.post({ trashId: data?.trashId ?? '' }, { headers });
    expect(restored.data?.path).toBe('/Tavern Night copy.mp3');
  });

  test('a trashed playing track stops for everyone and is not started again', async () => {
    const gm = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const track = await upload(gm.headers);
    AudioService.control(roomId, ['play', track.id]);
    const playerClient = await connect((await member(Permission.Player)).token);

    const stopped = waitFor<AudioPlayback[]>(playerClient, WebsocketEvents.AUDIO_STATE);
    const { data } = await audio.delete(
      { path: track.path, tabId: 'tab' },
      { headers: gm.headers },
    );
    expect(await stopped).toEqual([]);

    AudioService.control(roomId, ['play', track.id]);
    expect(AudioStore.snapshot(roomId)).toEqual([]);

    await audio.restore.post({ trashId: data?.trashId ?? '' }, { headers: gm.headers });
    expect(AudioStore.snapshot(roomId)).toEqual([]);
  });

  test('a trashed scene track leaves the scene, and restoring brings the assignment back', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const gone = await upload(headers);
    const kept = await upload(headers, { file: mp3('Kept.mp3') });
    await audio.scenes({ sceneId }).put({ trackIds: [gone.id, kept.id] }, { headers });

    const { data } = await audio.delete({ path: gone.path, tabId: 'tab' }, { headers });
    expect((await audio.scenes({ sceneId }).get({ headers })).data).toMatchObject([
      { trackId: kept.id },
    ]);

    await audio.scenes({ sceneId }).put({ trackIds: [kept.id] }, { headers });
    await audio.restore.post({ trashId: data?.trashId ?? '' }, { headers });
    const restoredIds = (await audio.scenes({ sceneId }).get({ headers })).data ?? [];
    expect(restoredIds.map((track) => track.trackId).toSorted()).toEqual(
      [kept.id, gone.id].toSorted(),
    );
  });

  test('purging the trash removes the track', async () => {
    const { headers } = await member(Permission.Gamemaster, gmId);
    const audio = api.rooms({ id: roomId }).audio;
    const track = await upload(headers);
    await audio.delete({ path: track.path, tabId: 'tab' }, { headers });

    await Trash.purgeOwner('tab');
    expect(db.query('SELECT id FROM audio_track WHERE id = ?').get(track.id)).toBeNull();
  });
});
