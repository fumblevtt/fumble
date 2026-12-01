import { treaty } from '@elysiajs/eden';
import { Permission } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { Trash } from '@server/storage/trash';
import { NoteStore } from '@server/store/notes';
import {
  cleanupTestStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NotesController } from './index';
import { NoteService } from './service';

const db = getTestDatabase();
const api = treaty(new Elysia().use(NotesController));

let roomId: string;
let gmId: string;
let playerId: string;
let gmHeaders: { cookie: string };
let playerHeaders: { cookie: string };

const headersOf = async (userId: string, role: Permission) => ({
  cookie: playerCookie(
    await PlayerAuthentication.signAccessToken({ userId, roomId, name: role, role }),
  ),
});

const keyOf = (ownerId: string) => ({ roomId, ownerId });
const create = (name: string, content = '', parentPath: string | null = null, ownerId = gmId) => {
  const id = NoteService.tree.create(keyOf(ownerId), { name, content, parentPath }).id;
  if (!id) throw new Error('note without id');
  NoteService.reindexTree(keyOf(ownerId));
  return id;
};
const notes = () => api.rooms({ id: roomId }).notes;
const paths = async (ownerId = gmId) =>
  (await NoteService.tree.list(keyOf(ownerId))).map((entry) => entry.path).toSorted();
const content = (noteId: string) => NoteService.getById({ roomId, noteId }).content;
const trash = async (path: string, headers = gmHeaders, playerId?: string) => {
  const { data } = await notes().delete({ path, tabId: 'tab', playerId }, { headers });
  return data?.trashId ?? '';
};

beforeEach(async () => {
  const fixture = createRoomFixture(db);
  roomId = fixture.roomId;
  gmId = fixture.ownerId;
  playerId = crypto.randomUUID();
  db.query(`INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)`).run(
    playerId,
    roomId,
    'Player',
    Permission.Player,
  );
  gmHeaders = await headersOf(gmId, Permission.Gamemaster);
  playerHeaders = await headersOf(playerId, Permission.Player);
});

afterEach(() => {
  Trash.clearForTesting();
  NoteStore.clearForTesting();
  db.run('DELETE FROM note_link');
  db.run('DELETE FROM note');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

describe('trash', () => {
  test('hides deleted notes and restores them with the same id and links', async () => {
    const gods = create('Gods');
    const index = create('Index', '[[Gods]]');
    const trashId = await trash('/Gods.md');

    expect(await paths()).toEqual(['/Index.md']);
    expect((await notes()({ noteId: gods }).get({ headers: gmHeaders })).status).toBe(404);
    expect(NoteService.backlinks(roomId, index, gmId)).toEqual([]);

    const restored = await notes().restore.post({ trashId }, { headers: gmHeaders });
    expect(restored.data).toMatchObject({ id: gods, path: '/Gods.md' });
    expect(await paths()).toEqual(['/Gods.md', '/Index.md']);
    expect(NoteService.backlinks(roomId, gods, gmId).map((link) => link.id)).toEqual([index]);
    expect((await notes().restore.post({ trashId }, { headers: gmHeaders })).status).toBe(404);
  });

  test('restores folders, and picks a free name when the old one is taken', async () => {
    NoteService.tree.create(keyOf(gmId), { name: 'Lore', isFolder: true });
    const gods = create('Gods', '', '/Lore');
    const trashId = await trash('/Lore');
    NoteService.tree.create(keyOf(gmId), { name: 'Lore', isFolder: true });

    const { data } = await notes().restore.post({ trashId }, { headers: gmHeaders });
    expect(data?.path).toBe('/Lore copy');
    expect(NoteService.getById({ roomId, noteId: gods }).path).toBe('/Lore copy/Gods.md');
  });

  test('reserves the trash folder name', async () => {
    const { status } = await notes().post(
      { name: '_trash', isFolder: true },
      { headers: gmHeaders },
    );
    expect(status).toBe(400);
  });

  test('purges what a tab deleted once it has been gone for a while', async () => {
    const gods = create('Gods');
    Trash.connect('tab');
    const trashId = await trash('/Gods.md');
    Trash.disconnect('tab', 0);
    await Bun.sleep(10);

    expect(db.query('SELECT id FROM note WHERE id = ?').get(gods)).toBeNull();
    expect(readdirSync(join(STORAGE.getNoteDir(roomId, gmId), '_trash'))).toEqual([]);
    expect((await notes().restore.post({ trashId }, { headers: gmHeaders })).status).toBe(404);
  });

  test('keeps the trash while the tab reconnects in time', async () => {
    create('Gods');
    Trash.connect('tab');
    const trashId = await trash('/Gods.md');
    Trash.disconnect('tab', 5);
    Trash.connect('tab');
    await Bun.sleep(10);
    expect((await notes().restore.post({ trashId }, { headers: gmHeaders })).status).toBe(200);
  });

  test('clears trash left from an earlier server run', async () => {
    const gods = create('Gods');
    await trash('/Gods.md');
    Trash.clearForTesting();

    await NoteService.tree.list(keyOf(gmId));
    expect(db.query('SELECT id FROM note WHERE id = ?').get(gods)).toBeNull();
    expect(readdirSync(join(STORAGE.getNoteDir(roomId, gmId), '_trash'))).toEqual([]);
  });

  test("keeps players from restoring into other players' trees", async () => {
    create('Gods');
    const trashId = await trash('/Gods.md');
    const { status } = await notes().restore.post(
      { trashId, playerId: gmId },
      { headers: playerHeaders },
    );
    expect(status).toBe(403);
  });
});

describe('clipboard', () => {
  test('copies notes with new ids and keeps links to the originals', async () => {
    NoteService.tree.create(keyOf(gmId), { name: 'Lore', isFolder: true });
    const gods = create('Gods', '[[Index]]', '/Lore');
    create('Index');

    const { data } = await notes().copy.post(
      { path: '/Lore', parentPath: '/' },
      { headers: gmHeaders },
    );
    expect(data?.path).toBe('/Lore copy');
    const copy = NoteService.files(keyOf(gmId)).find((file) => file.path === '/Lore copy/Gods.md');
    expect(copy?.id).not.toBe(gods);
    expect(content(copy?.id ?? '')).toBe('[[Index]]');
  });

  test("moves and copies into other players' trees for gamemasters only", async () => {
    const gods = create('Gods', '', null, playerId);
    create('Index', '[[Gods]]', null, playerId);

    const denied = await notes().move.post(
      { path: '/Index.md', parentPath: '/', playerId, targetPlayerId: gmId },
      { headers: playerHeaders },
    );
    expect(denied.status).toBe(403);

    await notes().copy.post(
      { path: '/Index.md', parentPath: '/', playerId, targetPlayerId: gmId },
      { headers: gmHeaders },
    );
    await notes().move.post(
      { path: '/Gods.md', parentPath: '/', playerId, targetPlayerId: gmId },
      { headers: gmHeaders },
    );
    expect(await paths(playerId)).toEqual(['/Index.md']);
    expect(await paths(gmId)).toEqual(['/Gods.md', '/Index.md']);
    expect(NoteService.getById({ roomId, noteId: gods }).playerId).toBe(gmId);
  });
});
