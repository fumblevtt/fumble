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
  const paths = async () =>
    (await NoteService.tree.list(roomId)).map((note) => note.path).toSorted();

  beforeEach(() => {
    roomId = createRoomFixture(db).roomId;
  });

  test('stores notes as markdown files with a row, and folders as directories', () => {
    const folder = NoteService.tree.create(roomId, { name: 'Lore', isFolder: true });
    const note = NoteService.tree.create(roomId, {
      name: 'Gods',
      parentPath: folder.path,
      content: '# Pantheon',
    });

    expect(folder).toMatchObject({ id: null, path: '/Lore', parentPath: null, isFolder: true });
    expect(note).toMatchObject({ path: '/Lore/Gods.md', parentPath: '/Lore', name: 'Gods' });
    expect(note.id).toBeString();
    const file = join(STORAGE.getNoteDir(roomId), 'Lore', 'Gods.md');
    expect(readFileSync(file, 'utf8')).toBe('# Pantheon');
    expect(rowPaths(roomId)).toEqual(['/Lore/Gods.md']);
  });

  test('lists notes and folders with their ids, but no other or hidden files', async () => {
    NoteService.tree.create(roomId, { name: 'Lore', isFolder: true });
    const note = NoteService.tree.create(roomId, { name: 'Gods', parentPath: '/Lore' });
    const root = STORAGE.getNoteDir(roomId);
    writeFileSync(join(root, 'image.png'), '');
    mkdirSync(join(root, '.obsidian'));
    writeFileSync(join(root, '.obsidian', 'app.md'), '');
    writeFileSync(join(root, '.draft.md'), '');

    const notes = await NoteService.tree.list(roomId);
    expect(notes.map((item) => item.path).toSorted()).toEqual(['/Lore', '/Lore/Gods.md']);
    expect(notes.find((item) => item.path === '/Lore/Gods.md')?.id).toBe(note.id);
    expect(notes.every((item) => !('content' in item))).toBe(true);
  });

  test('gives notes written outside the app an id, and forgets notes deleted outside it', async () => {
    const deleted = NoteService.tree.create(roomId, { name: 'Deleted' });
    const root = STORAGE.getNoteDir(roomId);
    writeFileSync(join(root, 'External.md'), 'from Obsidian');
    rmSync(join(root, 'Deleted.md'));

    const notes = await NoteService.tree.list(roomId);
    const external = notes.find((note) => note.path === '/External.md');
    expect(external?.id).toBeString();
    expect(NoteService.getById({ roomId, noteId: external!.id! }).content).toBe('from Obsidian');
    expect(rowPaths(roomId)).toEqual(['/External.md']);
    expect(() => NoteService.getById({ roomId, noteId: deleted.id! })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('returns the content of a note by its id', () => {
    const note = NoteService.tree.create(roomId, { name: 'Session 1', content: '# Hello' });
    expect(NoteService.getById({ roomId, noteId: note.id! })).toMatchObject({
      id: note.id,
      name: 'Session 1',
      content: '# Hello',
    });
  });

  test('trims names and rejects empty, hidden or link-breaking ones', () => {
    expect(NoteService.tree.create(roomId, { name: '  Tavern  ' }).path).toBe('/Tavern.md');
    for (const name of ['   ', '.hidden', 'a/b', 'a]]b', 'a|b', 'a#b', 'a^b', 'a\\b', '[[a']) {
      expect(() => NoteService.tree.create(roomId, { name })).toThrow(BadRequestError);
    }
  });

  test('rejects a name that is taken in the same folder, ignoring case', () => {
    NoteService.tree.create(roomId, { name: 'NPCs', isFolder: true });
    NoteService.tree.create(roomId, { name: 'Innkeeper' });

    expect(() => NoteService.tree.create(roomId, { name: 'innkeeper' })).toThrow(BadRequestError);
    expect(() => NoteService.tree.create(roomId, { name: 'npcs', isFolder: true })).toThrow(
      BadRequestError,
    );
    expect(() =>
      NoteService.tree.create(roomId, { name: 'Innkeeper', parentPath: '/NPCs' }),
    ).not.toThrow();
  });

  test('creates only in existing folders', () => {
    NoteService.tree.create(roomId, { name: 'Note' });
    expect(() => NoteService.tree.create(roomId, { name: 'X', parentPath: '/Note.md' })).toThrow(
      ResourceNotFoundError,
    );
    expect(() => NoteService.tree.create(roomId, { name: 'X', parentPath: '/Missing' })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('rejects paths outside the notes or to hidden files', () => {
    for (const path of ['/../secret.md', '/a/../../b.md', '/.obsidian']) {
      expect(() => NoteService.tree.rename(roomId, { path, name: 'x' })).toThrow(BadRequestError);
    }
  });

  test('saves content by id, without leaving temporary files', () => {
    const note = NoteService.tree.create(roomId, { name: 'Draft' });
    const saved = NoteService.save({ roomId, noteId: note.id!, content: 'text' });

    expect(saved).toMatchObject({ id: note.id, path: '/Draft.md' });
    expect(NoteService.getById({ roomId, noteId: note.id! }).content).toBe('text');
    expect(readdirSync(STORAGE.getNoteDir(roomId))).toEqual(['Draft.md']);
  });

  test('does not recreate a note that is gone when saving', () => {
    const note = NoteService.tree.create(roomId, { name: 'Gone' });
    const file = join(STORAGE.getNoteDir(roomId), 'Gone.md');
    rmSync(file);

    expect(() => NoteService.save({ roomId, noteId: note.id!, content: 'x' })).toThrow(
      ResourceNotFoundError,
    );
    expect(existsSync(file)).toBe(false);
  });

  test('keeps the id of a note when it or a folder above it is renamed', async () => {
    NoteService.tree.create(roomId, { name: 'lore', isFolder: true });
    const note = NoteService.tree.create(roomId, { name: 'tavern', parentPath: '/lore' });

    expect(NoteService.tree.rename(roomId, { path: '/lore', name: 'Lore' })).toMatchObject({
      id: null,
      path: '/Lore',
    });
    expect(NoteService.tree.rename(roomId, { path: '/Lore/tavern.md', name: 'Inn' })).toMatchObject(
      {
        id: note.id,
        path: '/Lore/Inn.md',
      },
    );
    expect(await paths()).toEqual(['/Lore', '/Lore/Inn.md']);
    expect(rowPaths(roomId)).toEqual(['/Lore/Inn.md']);

    NoteService.save({ roomId, noteId: note.id!, content: 'still found' });
    expect(readFileSync(join(STORAGE.getNoteDir(roomId), 'Lore', 'Inn.md'), 'utf8')).toBe(
      'still found',
    );
  });

  test('only updates the rows inside a renamed folder, not of folders with a similar name', () => {
    NoteService.tree.create(roomId, { name: 'A', isFolder: true });
    NoteService.tree.create(roomId, { name: 'A_B', isFolder: true });
    NoteService.tree.create(roomId, { name: 'n', parentPath: '/A' });
    NoteService.tree.create(roomId, { name: 'n', parentPath: '/A_B' });

    NoteService.tree.rename(roomId, { path: '/A', name: 'C' });
    expect(rowPaths(roomId)).toEqual(['/A_B/n.md', '/C/n.md']);
  });

  test('rejects renaming onto a taken name', () => {
    NoteService.tree.create(roomId, { name: 'A' });
    NoteService.tree.create(roomId, { name: 'B' });
    expect(() => NoteService.tree.rename(roomId, { path: '/A.md', name: 'b' })).toThrow(
      BadRequestError,
    );
  });

  test('moves notes and folders, keeping ids, but not a folder into itself', async () => {
    NoteService.tree.create(roomId, { name: 'Outer', isFolder: true });
    NoteService.tree.create(roomId, { name: 'Inner', isFolder: true, parentPath: '/Outer' });
    const note = NoteService.tree.create(roomId, { name: 'Note' });

    const moved = NoteService.tree.move(roomId, { path: '/Note.md', parentPath: '/Outer/Inner' });
    expect(moved).toMatchObject({ id: note.id, path: '/Outer/Inner/Note.md' });
    NoteService.tree.move(roomId, { path: '/Outer/Inner', parentPath: '/' });
    expect(rowPaths(roomId)).toEqual(['/Inner/Note.md']);

    expect(() => NoteService.tree.move(roomId, { path: '/Outer', parentPath: '/Outer' })).toThrow(
      BadRequestError,
    );
    NoteService.tree.move(roomId, { path: '/Outer', parentPath: '/' });
    expect(await paths()).toEqual(['/Inner', '/Inner/Note.md', '/Outer']);
  });

  test('rejects a move onto a taken name', () => {
    NoteService.tree.create(roomId, { name: 'F', isFolder: true });
    NoteService.tree.create(roomId, { name: 'Same', parentPath: '/F' });
    NoteService.tree.create(roomId, { name: 'same' });

    expect(() => NoteService.tree.move(roomId, { path: '/same.md', parentPath: '/F' })).toThrow(
      BadRequestError,
    );
  });

  test('deletes a folder with everything in it and their rows, but never the root', async () => {
    NoteService.tree.create(roomId, { name: 'Outer', isFolder: true });
    NoteService.tree.create(roomId, { name: 'Deep', parentPath: '/Outer' });
    NoteService.tree.create(roomId, { name: 'Kept' });

    await NoteService.tree.delete(roomId, { path: '/Outer' });
    expect(await paths()).toEqual(['/Kept.md']);
    expect(rowPaths(roomId)).toEqual(['/Kept.md']);
    expect(readdirSync(STORAGE.getRoomRoot(roomId)).toSorted()).toEqual(['notes']);
    const error = await NoteService.tree.delete(roomId, { path: '/' }).catch((reason) => reason);
    expect(error).toBeInstanceOf(ResourceNotFoundError);
  });

  test('keeps the notes of rooms apart', () => {
    const note = NoteService.tree.create(roomId, { name: 'Mine' });
    const otherRoom = createRoomFixture(db).roomId;
    expect(() => NoteService.getById({ roomId: otherRoom, noteId: note.id! })).toThrow(
      ResourceNotFoundError,
    );
  });

  test('a note renamed outside the app is found under its new path', async () => {
    NoteService.tree.create(roomId, { name: 'Old' });
    const root = STORAGE.getNoteDir(roomId);
    renameSync(join(root, 'Old.md'), join(root, 'New.md'));

    expect(await paths()).toEqual(['/New.md']);
    expect(rowPaths(roomId)).toEqual(['/New.md']);
  });
});

describe('NotesController', () => {
  let roomId: string;
  let gmHeaders: { cookie: string };
  let playerHeaders: { cookie: string };

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;

    const gmToken = await PlayerAuthentication.signAccessToken({
      userId: fixture.ownerId,
      roomId,
      name: 'Game Master',
      role: Permission.Gamemaster,
    });
    gmHeaders = { cookie: playerCookie(gmToken) };

    const playerToken = await PlayerAuthentication.signAccessToken({
      userId: crypto.randomUUID(),
      roomId,
      name: 'Player',
      role: Permission.Player,
    });
    playerHeaders = { cookie: playerCookie(playerToken) };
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
    expect(listed.data?.map((note) => note.path).toSorted()).toEqual(['/Lore', '/Lore/Gods.md']);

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
    expect(read.data).toMatchObject({ name: 'Deities', content: 'new' });

    const deleted = await notes.delete({ path: '/Deities.md' }, { headers });
    expect(deleted.status).toBe(204);
    expect((await notes({ noteId }).get({ headers })).status).toBe(404);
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

  test('answers 403 for players', async () => {
    const note = NoteService.tree.create(roomId, { name: 'Secret' });
    const notes = api.rooms({ id: roomId }).notes;

    expect((await notes.get({ headers: playerHeaders })).status).toBe(403);
    expect((await notes({ noteId: note.id! }).get({ headers: playerHeaders })).status).toBe(403);
    expect((await notes.post({ name: 'X' }, { headers: playerHeaders })).status).toBe(403);
  });
});
