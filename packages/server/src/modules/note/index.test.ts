import { treaty } from '@elysiajs/eden';
import { Permission } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { STORAGE } from '@server/config/storage';
import { BadRequestError, ResourceNotFoundError } from '@server/exceptions';
import {
  cleanupTestStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { NotesController } from './index';
import { NoteService } from './service';

const db = getTestDatabase();

const app = new Elysia().use(NotesController);
const api = treaty(app);

afterEach(() => {
  db.run('DELETE FROM note');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

const rowPaths = (roomId: string) =>
  db
    .query<{ filePath: string }, [string]>(`SELECT filePath FROM note WHERE room_id = ?`)
    .all(roomId)
    .map((row) => row.filePath)
    .toSorted();

describe('NoteService', () => {
  let roomId: string;
  let ownerId: string;
  const key = () => ({ roomId, ownerId });
  const paths = async () =>
    (await NoteService.tree.list(key())).map((note) => note.path).toSorted();

  beforeEach(() => {
    ({ roomId, ownerId } = createRoomFixture(db));
  });

  test('stores notes as markdown files with a row, and folders as directories', () => {
    const folder = NoteService.tree.create(key(), { name: 'Lore', isFolder: true });
    const note = NoteService.tree.create(key(), {
      name: 'Gods',
      parentPath: folder.path,
      content: '# Pantheon',
    });

    expect(folder).toMatchObject({ id: null, path: '/Lore', parentPath: null, isFolder: true });
    expect(note).toMatchObject({ path: '/Lore/Gods.md', parentPath: '/Lore', name: 'Gods' });
    expect(note.id).toBeString();
    const file = join(STORAGE.getNoteDir(roomId, ownerId), 'Lore', 'Gods.md');
    expect(readFileSync(file, 'utf8')).toBe('# Pantheon');
    expect(rowPaths(roomId)).toEqual(['/Lore/Gods.md']);
  });

  test('lists notes and folders with their ids, but no other or hidden files', async () => {
    NoteService.tree.create(key(), { name: 'Lore', isFolder: true });
    const note = NoteService.tree.create(key(), { name: 'Gods', parentPath: '/Lore' });
    const root = STORAGE.getNoteDir(roomId, ownerId);
    writeFileSync(join(root, 'report.docx'), '');
    mkdirSync(join(root, '.obsidian'));
    writeFileSync(join(root, '.obsidian', 'app.md'), '');
    writeFileSync(join(root, '.draft.md'), '');

    const notes = await NoteService.tree.list(key());
    expect(notes.map((item) => item.path).toSorted()).toEqual(['/Lore', '/Lore/Gods.md']);
    expect(notes.find((item) => item.path === '/Lore/Gods.md')?.id).toBe(note.id);
    expect(notes.every((item) => !('content' in item))).toBe(true);
  });

  test('gives notes written outside the app an id, and forgets notes deleted outside it', async () => {
    const deleted = NoteService.tree.create(key(), { name: 'Deleted' });
    const root = STORAGE.getNoteDir(roomId, ownerId);
    writeFileSync(join(root, 'External.md'), 'from Obsidian');
    rmSync(join(root, 'Deleted.md'));

    const notes = await NoteService.tree.list(key());
    const external = notes.find((note) => note.path === '/External.md');
    expect(external?.id).toBeString();
    expect(NoteService.getById({ roomId, noteId: external!.id! }).content).toBe('from Obsidian');
    expect(rowPaths(roomId)).toEqual(['/External.md']);
    expect(() => NoteService.getById({ roomId, noteId: deleted.id! })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('returns the content of a note by its id', () => {
    const note = NoteService.tree.create(key(), { name: 'Session 1', content: '# Hello' });
    expect(NoteService.getById({ roomId, noteId: note.id! })).toMatchObject({
      id: note.id,
      name: 'Session 1',
      content: '# Hello',
    });
  });

  test('trims names and rejects empty, hidden or link-breaking ones', () => {
    expect(NoteService.tree.create(key(), { name: '  Tavern  ' }).path).toBe('/Tavern.md');
    for (const name of ['   ', '.hidden', 'a/b', 'a]]b', 'a|b', 'a#b', 'a^b', 'a\\b', '[[a']) {
      expect(() => NoteService.tree.create(key(), { name })).toThrow(BadRequestError);
    }
  });

  test('rejects a name that is taken in the same folder, ignoring case', () => {
    NoteService.tree.create(key(), { name: 'NPCs', isFolder: true });
    NoteService.tree.create(key(), { name: 'Innkeeper' });

    expect(() => NoteService.tree.create(key(), { name: 'innkeeper' })).toThrow(BadRequestError);
    expect(() => NoteService.tree.create(key(), { name: 'npcs', isFolder: true })).toThrow(
      BadRequestError,
    );
    expect(() =>
      NoteService.tree.create(key(), { name: 'Innkeeper', parentPath: '/NPCs' }),
    ).not.toThrow();
  });

  test('creates only in existing folders', () => {
    NoteService.tree.create(key(), { name: 'Note' });
    expect(() => NoteService.tree.create(key(), { name: 'X', parentPath: '/Note.md' })).toThrow(
      ResourceNotFoundError,
    );
    expect(() => NoteService.tree.create(key(), { name: 'X', parentPath: '/Missing' })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('rejects paths outside the notes or to hidden files', () => {
    for (const path of ['/../secret.md', '/a/../../b.md', '/.obsidian']) {
      expect(() => NoteService.tree.rename(key(), { path, name: 'x' })).toThrow(BadRequestError);
    }
  });

  test('saves content by id, without leaving temporary files', () => {
    const note = NoteService.tree.create(key(), { name: 'Draft' });
    const saved = NoteService.save({ roomId, noteId: note.id!, content: 'text' });

    expect(saved).toMatchObject({ id: note.id, path: '/Draft.md' });
    expect(NoteService.getById({ roomId, noteId: note.id! }).content).toBe('text');
    expect(readdirSync(STORAGE.getNoteDir(roomId, ownerId))).toEqual(['Draft.md']);
  });

  test('does not recreate a note that is gone when saving', () => {
    const note = NoteService.tree.create(key(), { name: 'Gone' });
    const file = join(STORAGE.getNoteDir(roomId, ownerId), 'Gone.md');
    rmSync(file);

    expect(() => NoteService.save({ roomId, noteId: note.id!, content: 'x' })).toThrow(
      ResourceNotFoundError,
    );
    expect(existsSync(file)).toBe(false);
  });

  test('keeps the id of a note when it or a folder above it is renamed', async () => {
    NoteService.tree.create(key(), { name: 'lore', isFolder: true });
    const note = NoteService.tree.create(key(), { name: 'tavern', parentPath: '/lore' });

    expect(NoteService.tree.rename(key(), { path: '/lore', name: 'Lore' })).toMatchObject({
      id: null,
      path: '/Lore',
    });
    expect(NoteService.tree.rename(key(), { path: '/Lore/tavern.md', name: 'Inn' })).toMatchObject({
      id: note.id,
      path: '/Lore/Inn.md',
    });
    expect(await paths()).toEqual(['/Lore', '/Lore/Inn.md']);
    expect(rowPaths(roomId)).toEqual(['/Lore/Inn.md']);

    NoteService.save({ roomId, noteId: note.id!, content: 'still found' });
    expect(readFileSync(join(STORAGE.getNoteDir(roomId, ownerId), 'Lore', 'Inn.md'), 'utf8')).toBe(
      'still found',
    );
  });

  test('only updates the rows inside a renamed folder, not of folders with a similar name', () => {
    NoteService.tree.create(key(), { name: 'A', isFolder: true });
    NoteService.tree.create(key(), { name: 'A_B', isFolder: true });
    NoteService.tree.create(key(), { name: 'n', parentPath: '/A' });
    NoteService.tree.create(key(), { name: 'n', parentPath: '/A_B' });

    NoteService.tree.rename(key(), { path: '/A', name: 'C' });
    expect(rowPaths(roomId)).toEqual(['/A_B/n.md', '/C/n.md']);
  });

  test('rejects renaming onto a taken name', () => {
    NoteService.tree.create(key(), { name: 'A' });
    NoteService.tree.create(key(), { name: 'B' });
    expect(() => NoteService.tree.rename(key(), { path: '/A.md', name: 'b' })).toThrow(
      BadRequestError,
    );
  });

  test('moves notes and folders, keeping ids, but not a folder into itself', async () => {
    NoteService.tree.create(key(), { name: 'Outer', isFolder: true });
    NoteService.tree.create(key(), { name: 'Inner', isFolder: true, parentPath: '/Outer' });
    const note = NoteService.tree.create(key(), { name: 'Note' });

    const moved = NoteService.tree.move(key(), { path: '/Note.md', parentPath: '/Outer/Inner' });
    expect(moved).toMatchObject({ id: note.id, path: '/Outer/Inner/Note.md' });
    NoteService.tree.move(key(), { path: '/Outer/Inner', parentPath: '/' });
    expect(rowPaths(roomId)).toEqual(['/Inner/Note.md']);

    expect(() => NoteService.tree.move(key(), { path: '/Outer', parentPath: '/Outer' })).toThrow(
      BadRequestError,
    );
    NoteService.tree.move(key(), { path: '/Outer', parentPath: '/' });
    expect(await paths()).toEqual(['/Inner', '/Inner/Note.md', '/Outer']);
  });

  test('rejects a move onto a taken name', () => {
    NoteService.tree.create(key(), { name: 'F', isFolder: true });
    NoteService.tree.create(key(), { name: 'Same', parentPath: '/F' });
    NoteService.tree.create(key(), { name: 'same' });

    expect(() => NoteService.tree.move(key(), { path: '/same.md', parentPath: '/F' })).toThrow(
      BadRequestError,
    );
  });

  test('deletes a folder with everything in it and their rows, but never the root', async () => {
    NoteService.tree.create(key(), { name: 'Outer', isFolder: true });
    NoteService.tree.create(key(), { name: 'Deep', parentPath: '/Outer' });
    NoteService.tree.create(key(), { name: 'Kept' });

    await NoteService.tree.delete(key(), { path: '/Outer' });
    expect(await paths()).toEqual(['/Kept.md']);
    expect(rowPaths(roomId)).toEqual(['/Kept.md']);
    expect(readdirSync(STORAGE.getRoomRoot(roomId)).toSorted()).toEqual(['notes']);
    const error = await NoteService.tree.delete(key(), { path: '/' }).catch((reason) => reason);
    expect(error).toBeInstanceOf(ResourceNotFoundError);
  });

  test('keeps the notes of rooms apart', () => {
    const note = NoteService.tree.create(key(), { name: 'Mine' });
    const otherRoom = createRoomFixture(db).roomId;
    expect(() => NoteService.getById({ roomId: otherRoom, noteId: note.id! })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('a note renamed outside the app is found under its new path', async () => {
    NoteService.tree.create(key(), { name: 'Old' });
    const root = STORAGE.getNoteDir(roomId, ownerId);
    renameSync(join(root, 'Old.md'), join(root, 'New.md'));

    expect(await paths()).toEqual(['/New.md']);
    expect(rowPaths(roomId)).toEqual(['/New.md']);
  });
});

describe('NotesController', () => {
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

  test('lets the gamemaster create, read, save, rename, move and delete notes', async () => {
    const notes = api.rooms({ id: roomId }).notes;
    const headers = gmHeaders;

    const folder = await notes.post({ name: 'Lore', isFolder: true }, { headers });
    expect(folder.status).toBe(200);
    const created = await notes.post(
      { name: 'Gods', parentPath: '/Lore', content: '# Pantheon' },
      { headers },
    );
    expect(created.data?.path).toBe('/Lore/Gods.md');
    const noteId = created.data!.id!;

    const listed = await notes.get({ headers });
    const own = listed.data?.find((tree) => tree.playerId === gmId);
    expect(own?.entries.map((note) => note.path).toSorted()).toEqual(['/Lore', '/Lore/Gods.md']);

    const renamed = await notes.rename.post(
      { path: '/Lore/Gods.md', name: 'Deities' },
      { headers },
    );
    expect(renamed.data).toMatchObject({ id: noteId, path: '/Lore/Deities.md' });

    const moved = await notes.move.post({ path: '/Lore/Deities.md', parentPath: '/' }, { headers });
    expect(moved.data?.path).toBe('/Deities.md');

    const saved = await notes({ noteId }).put({ content: 'new' }, { headers });
    expect(saved.data?.path).toBe('/Deities.md');

    const read = await notes({ noteId }).get({ headers });
    expect(read.data).toMatchObject({ name: 'Deities', content: 'new', playerId: gmId });

    const deleted = await notes.delete({ path: '/Deities.md' }, { headers });
    expect(deleted.data).toEqual({ orphanedAttachments: [], trashId: null });
    expect((await notes({ noteId }).get({ headers })).status).toBe(404);
  });

  test("lists players their own notes, and gamemasters every player's", async () => {
    NoteService.tree.create({ roomId, ownerId: gmId }, { name: 'Plot' });
    NoteService.tree.create({ roomId, ownerId: playerId }, { name: 'Diary' });
    const notes = api.rooms({ id: roomId }).notes;

    const forPlayer = await notes.get({ headers: playerHeaders });
    expect(forPlayer.data?.map((tree) => tree.playerId)).toEqual([playerId]);
    expect(forPlayer.data?.[0]?.entries.map((note) => note.path)).toEqual(['/Diary.md']);

    const forGm = await notes.get({ headers: gmHeaders });
    expect(forGm.data?.map((tree) => tree.playerId).toSorted()).toEqual(
      [gmId, playerId].toSorted(),
    );
  });

  test('lets players keep their own notes', async () => {
    const notes = api.rooms({ id: roomId }).notes;
    const created = await notes.post(
      { name: 'Diary', content: 'day 1' },
      { headers: playerHeaders },
    );
    const noteId = created.data!.id!;

    expect(
      (await notes({ noteId }).put({ content: 'day 2' }, { headers: playerHeaders })).status,
    ).toBe(200);
    expect((await notes({ noteId }).get({ headers: playerHeaders })).data).toMatchObject({
      content: 'day 2',
      playerId,
    });
  });

  test("keeps players out of other players' notes", async () => {
    const secret = NoteService.tree.create({ roomId, ownerId: gmId }, { name: 'Secret' });
    const notes = api.rooms({ id: roomId }).notes;
    const headers = playerHeaders;

    expect((await notes({ noteId: secret.id! }).get({ headers })).status).toBe(403);
    expect((await notes({ noteId: secret.id! }).put({ content: 'x' }, { headers })).status).toBe(
      403,
    );
    expect((await notes.post({ name: 'X', playerId: gmId }, { headers })).status).toBe(403);
    expect(
      (await notes.rename.post({ path: '/Secret.md', name: 'Y', playerId: gmId }, { headers }))
        .status,
    ).toBe(403);
    expect((await notes.delete({ path: '/Secret.md', playerId: gmId }, { headers })).status).toBe(
      403,
    );
  });

  test("lets gamemasters read and change players' notes", async () => {
    const diary = NoteService.tree.create({ roomId, ownerId: playerId }, { name: 'Diary' });
    const notes = api.rooms({ id: roomId }).notes;
    const headers = gmHeaders;

    expect((await notes({ noteId: diary.id! }).put({ content: 'seen' }, { headers })).status).toBe(
      200,
    );
    expect((await notes({ noteId: diary.id! }).get({ headers })).data?.content).toBe('seen');
    const created = await notes.post({ name: 'Hint', playerId }, { headers });
    expect(created.status).toBe(200);
    expect(NoteService.getById({ roomId, noteId: created.data!.id! }).playerId).toBe(playerId);
  });

  test('answers 400 for an invalid name or path', async () => {
    const notes = api.rooms({ id: roomId }).notes;
    expect((await notes.post({ name: 'a/b' }, { headers: gmHeaders })).status).toBe(400);
    expect(
      (await notes.rename.post({ path: '/../x.md', name: 'y' }, { headers: gmHeaders })).status,
    ).toBe(400);
  });

  test('answers 401 without a token', async () => {
    const { status } = await api.rooms({ id: roomId }).notes.get();
    expect(status).toBe(401);
  });
});
