import { treaty } from '@elysiajs/eden';
import { ChangeSet } from '@codemirror/state';
import { Permission } from '@fumblevtt/shared';
import { PlayerAuthentication } from '@server/auth/player';
import { NoteStore } from '@server/store/notes';
import {
  cleanupTestStorage,
  createRoomFixture,
  getTestDatabase,
  playerCookie,
} from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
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

const gmTree = () => ({ roomId, ownerId: gmId });
const playerTree = () => ({ roomId, ownerId: playerId });
const create = (name: string, content = '', parentPath: string | null = null, key = gmTree()) => {
  const id = NoteService.tree.create(key, { name, content, parentPath }).id;
  if (!id) throw new Error('note without id');
  NoteService.reindexTree(key);
  return id;
};
const folder = (name: string, key = gmTree()) =>
  NoteService.tree.create(key, { name, isFolder: true });
const content = (noteId: string) => NoteService.getById({ roomId, noteId }).content;
const targets = (sourceId: string) =>
  db
    .query<{ target_id: string; kind: string }, [string]>(
      'SELECT target_id, kind FROM note_link WHERE source_id = ? ORDER BY kind, target_id',
    )
    .all(sourceId);
const notes = () => api.rooms({ id: roomId }).notes;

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
  NoteStore.clearForTesting();
  db.run('DELETE FROM note_link');
  db.run('DELETE FROM note');
  db.run('DELETE FROM room');
  cleanupTestStorage();
});

describe('link index', () => {
  test('follows saves, creates and deletes', async () => {
    const gods = create('Gods');
    const index = create('Index', '[[Gods]] [[Tavern]]');
    expect(targets(index)).toEqual([{ target_id: gods, kind: 'link' }]);

    const tavern = create('Tavern');
    NoteService.reindexTree(gmTree());
    expect(
      targets(index)
        .map((row) => row.target_id)
        .toSorted(),
    ).toEqual([gods, tavern].toSorted());

    NoteService.save({ roomId, noteId: index, content: '![[Tavern]]' });
    expect(targets(index)).toEqual([{ target_id: tavern, kind: 'embed' }]);

    await NoteService.tree.delete(gmTree(), { path: '/Tavern.md' });
    expect(targets(index)).toEqual([]);
  });

  test('indexes app links across owners', () => {
    const mine = create('Mine', '', null, playerTree());
    const gmNote = create('Plans', `[x](fumble://note/${mine})`);
    expect(targets(gmNote)).toEqual([{ target_id: mine, kind: 'link' }]);
  });
});

describe('backlinks', () => {
  test('list linking notes with the linking line, only those the viewer may see', async () => {
    const target = create('Target', '', null, playerTree());
    create('Own', 'intro\nsee [[Target]] here\nmore', null, playerTree());
    create('Secret', `[gm](fumble://note/${target})`);

    const asPlayer = await notes()({ noteId: target }).backlinks.get({ headers: playerHeaders });
    expect(asPlayer.status).toBe(200);
    expect(asPlayer.data?.map((link) => [link.name, link.snippets])).toEqual([
      ['Own', ['see [[Target]] here']],
    ]);

    const asGm = await notes()({ noteId: target }).backlinks.get({ headers: gmHeaders });
    expect(asGm.data?.map((link) => link.name).toSorted()).toEqual(['Own', 'Secret']);
  });

  test('are refused without view access to the target', async () => {
    const target = create('Hidden');
    const { status } = await notes()({ noteId: target }).backlinks.get({ headers: playerHeaders });
    expect(status).toBe(403);
  });
});

describe('rewriting links', () => {
  test('a rename rewrites wiki and markdown links, keeping aliases and headings', async () => {
    folder('Lore');
    create('Gods', '', '/Lore');
    const index = create(
      'Index',
      '[[Gods|the gods]] ![[Gods#Pantheon]] [md](Lore/Gods.md) `[[Gods]]`',
    );

    const { status } = await notes().rename.post(
      { path: '/Lore/Gods.md', name: 'Old Gods' },
      { headers: gmHeaders },
    );
    expect(status).toBe(200);
    expect(content(index)).toBe(
      '[[Old Gods|the gods]] ![[Old Gods#Pantheon]] [md](Lore/Old%20Gods.md) `[[Gods]]`',
    );
  });

  test('a rename that makes a name ambiguous writes the path', async () => {
    folder('Lore');
    create('Gods', '', '/Lore');
    create('Temple');
    const index = create('Index', '[[Gods]]');

    await notes().rename.post({ path: '/Temple.md', name: 'Gods' }, { headers: gmHeaders });
    expect(content(index)).toBe('[[Lore/Gods]]');
  });

  test('moving a note fixes its own relative links and links to it', async () => {
    folder('Places');
    create('Tavern', '', '/Places');
    const moved = create('Journal', '[t](Places/Tavern.md) [[Tavern]]');
    const index = create('Index', '[j](Journal.md)');

    const { status } = await notes().move.post(
      { path: '/Journal.md', parentPath: '/Places' },
      { headers: gmHeaders },
    );
    expect(status).toBe(200);
    expect(content(moved)).toBe('[t](Tavern.md) [[Tavern]]');
    expect(content(index)).toBe('[j](Places/Journal.md)');
  });

  test('renaming a folder rewrites links into it', async () => {
    folder('Lore');
    create('Gods', '', '/Lore');
    create('Gods');
    const index = create('Index', '[[Lore/Gods]]');

    await notes().rename.post({ path: '/Lore', name: 'Myths' }, { headers: gmHeaders });
    expect(content(index)).toBe('[[Myths/Gods]]');
  });

  test('rewrites an open note through its session, keeping concurrent edits', async () => {
    create('Gods');
    const index = create('Index', 'see [[Gods]]');
    const session = NoteStore.open({ roomId, noteId: index }, 'tab');
    const typed = ChangeSet.of({ from: 0, insert: 'Hello, ' }, session.doc.length);
    NoteStore.push({ roomId, noteId: index }, session.version, [
      { clientID: 'tab', changes: typed.toJSON() },
    ]);

    await notes().rename.post({ path: '/Gods.md', name: 'Pantheon' }, { headers: gmHeaders });
    expect(NoteStore.peek({ roomId, noteId: index })).toBe('Hello, see [[Pantheon]]');
  });
});
