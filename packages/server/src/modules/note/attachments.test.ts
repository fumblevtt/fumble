import { treaty } from '@elysiajs/eden';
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
const create = (name: string, content = '', parentPath: string | null = null, key = gmTree()) => {
  const id = NoteService.tree.create(key, { name, content, parentPath }).id;
  if (!id) throw new Error('note without id');
  NoteService.reindexTree(key);
  return id;
};
const folder = (name: string, key = gmTree()) =>
  NoteService.tree.create(key, { name, isFolder: true });
const content = (noteId: string) => NoteService.getById({ roomId, noteId }).content;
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

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const image = (name: string) => new File([PNG], `${name}.png`, { type: 'image/png' });
const upload = async (name: string, headers = gmHeaders, playerId?: string) => {
  const { data, status } = await notes().files.post(
    { file: image(name), name, ...(playerId && { playerId }) },
    { headers },
  );
  return { entry: data, status };
};

describe('attachments', () => {
  test('stores an uploaded image in the _assets folder at the root of the tree', async () => {
    const { entry, status } = await upload('Pasted image 1');
    expect(status).toBe(200);
    expect(entry).toMatchObject({ path: '/_assets/Pasted image 1.png', name: 'Pasted image 1' });
    const again = await upload('Pasted image 1');
    expect(again.entry?.path).toBe('/_assets/Pasted image 1 copy.png');
  });

  test('rejects files that are not images', async () => {
    const { status } = await notes().files.post(
      { file: new File(['hello'], 'x.png', { type: 'image/png' }), name: 'x' },
      { headers: gmHeaders },
    );
    expect(status).toBe(400);
  });

  test("keeps players from uploading into, or reading, other players' attachments", async () => {
    const { entry } = await upload('Secret');
    expect((await upload('Mine', playerHeaders, gmId)).status).toBe(403);
    const noteId = entry?.id ?? '';
    expect((await notes()({ noteId }).file.get({ headers: playerHeaders })).status).toBe(403);
    const served = await notes()({ noteId }).file.get({ headers: gmHeaders });
    expect(served.status).toBe(200);
    expect(served.response.headers.get('content-type')).toBe('image/png');
  });

  test('is never opened or read as a note', async () => {
    const { entry } = await upload('Map');
    expect((await notes()({ noteId: entry?.id ?? '' }).get({ headers: gmHeaders })).status).toBe(
      400,
    );
  });

  test('renaming changes a text file type by its extension, but never an image or folder', async () => {
    const rename = (path: string, name: string) =>
      notes().rename.post({ path, name }, { headers: gmHeaders });
    create('Script');
    expect((await rename('/Script.md', 'script.lua')).data?.path).toBe('/script.lua');
    expect((await rename('/script.lua', 'script')).data?.path).toBe('/script.md');
    await upload('Map');
    expect((await rename('/_assets/Map.png', 'World.png')).data?.path).toBe('/_assets/World.png');
    expect((await rename('/_assets/World.png', 'Earth')).data?.path).toBe('/_assets/Earth.png');
    folder('Scripts');
    expect((await rename('/Scripts', 'Scripts.lua')).data?.path).toBe('/Scripts.lua');
  });

  test('renaming an image rewrites embeds in both syntaxes', async () => {
    await upload('Map');
    const index = create('Index', '![[Map.png]] ![](_assets/Map.png)');
    await notes().rename.post({ path: '/_assets/Map.png', name: 'World' }, { headers: gmHeaders });
    expect(content(index)).toBe('![[/_assets/World.png]] ![](/_assets/World.png)');
  });

  test('moving and renaming an image rewrites full-path embeds in both syntaxes', async () => {
    await upload('Map');
    folder('Maps');
    const index = create('Index', '![[/_assets/Map.png]] ![](/_assets/Map.png)');
    await notes().move.post(
      { path: '/_assets/Map.png', parentPath: '/Maps' },
      { headers: gmHeaders },
    );
    expect(content(index)).toBe('![[/Maps/Map.png]] ![](/Maps/Map.png)');
    await notes().rename.post({ path: '/Maps/Map.png', name: 'World Map' }, { headers: gmHeaders });
    expect(content(index)).toBe('![[/Maps/World Map.png]] ![](/Maps/World%20Map.png)');
  });

  test('deleting notes lists the images only they embedded', async () => {
    const map = (await upload('Map')).entry;
    const shared = (await upload('Shared')).entry;
    folder('Old');
    create('A', '![[Map.png]] ![[Shared.png]]', '/Old');
    create('B', '![](../Shared.png)', '/Old');
    create('Keep', '![[Shared.png]]');

    const { data } = await notes().delete({ path: '/Old' }, { headers: gmHeaders });
    expect(data?.orphanedAttachments.map((entry) => entry.id)).toEqual([map?.id ?? '']);
    expect(shared?.id).toBeString();
  });
});

const text = (name: string, content: string | Uint8Array) =>
  new File([content], name, { type: 'text/plain' });
const send = (file: File, name: string, extra: { parentPath?: string; playerId?: string } = {}) =>
  notes().files.post({ file, name, ...extra }, { headers: gmHeaders });

describe('text files', () => {
  test('inline create lets the typed extension decide between a note and a text file', async () => {
    const lua = await notes().post({ name: 'script.lua' }, { headers: gmHeaders });
    expect(lua.data).toMatchObject({ path: '/script.lua', name: 'script' });
    const plain = await notes().post({ name: 'Gods' }, { headers: gmHeaders });
    expect(plain.data?.path).toBe('/Gods.md');
    const markdown = await notes().post({ name: 'Places.md' }, { headers: gmHeaders });
    expect(markdown.data?.path).toBe('/Places.md');
    const dotted = await notes().post({ name: 'v2.final' }, { headers: gmHeaders });
    expect(dotted.data?.path).toBe('/v2.final.md');
    const listed = await NoteService.tree.list(gmTree());
    expect(listed.map((entry) => entry.path).toSorted()).toEqual([
      '/Gods.md',
      '/Places.md',
      '/script.lua',
      '/v2.final.md',
    ]);
  });

  test('is opened and edited like a note', async () => {
    const created = await notes().post({ name: 'script.lua' }, { headers: gmHeaders });
    const noteId = created.data?.id ?? '';
    expect(
      (await notes()({ noteId }).put({ content: 'print(1)' }, { headers: gmHeaders })).status,
    ).toBe(200);
    expect(content(noteId)).toBe('print(1)');
    expect((await notes()({ noteId }).get({ headers: gmHeaders })).data?.content).toBe('print(1)');
    expect((await notes()({ noteId }).file.get({ headers: gmHeaders })).status).toBe(400);
  });

  test('uploads text into the given folder and keeps images in _assets without one', async () => {
    folder('Scripts');
    const inFolder = await send(text('main.lua', 'return 1'), 'main.lua', {
      parentPath: '/Scripts',
    });
    expect(inFolder.data).toMatchObject({ path: '/Scripts/main.lua', name: 'main' });
    const again = await send(text('main.lua', 'return 2'), 'main.lua', { parentPath: '/Scripts' });
    expect(again.data?.path).toBe('/Scripts/main copy.lua');
    const root = await send(text('notes.json', '{}'), 'notes.json', { parentPath: '/' });
    expect(root.data?.path).toBe('/notes.json');
    const asset = await send(image('Map'), 'Map');
    expect(asset.data?.path).toBe('/_assets/Map.png');
    const dropped = await send(image('Map'), 'Map', { parentPath: '/Scripts' });
    expect(dropped.data?.path).toBe('/Scripts/Map.png');
    expect(content(inFolder.data?.id ?? '')).toBe('return 1');
  });

  test('rejects unsupported types, invalid UTF-8 and NUL bytes', async () => {
    expect((await send(text('a.exe', 'hello'), 'a.exe')).status).toBe(400);
    expect((await send(text('noextension', 'hello'), 'noextension')).status).toBe(400);
    expect((await send(text('a.lua', new Uint8Array([0x61, 0xff, 0xfe])), 'a.lua')).status).toBe(
      400,
    );
    expect((await send(text('a.lua', new Uint8Array([0x61, 0, 0x62])), 'a.lua')).status).toBe(400);
    expect((await send(text('a.lua', 'x'), 'a.lua', { parentPath: '/Missing' })).status).toBe(404);
    expect((await send(text('a.lua', 'x'), 'a.lua', { playerId: gmId })).status).toBe(200);
  });

  test('is not scanned for links or listed as a link source', async () => {
    const target = create('Target');
    const lua = await notes().post({ name: 'script.lua' }, { headers: gmHeaders });
    await notes()({ noteId: lua.data?.id ?? '' }).put(
      { content: '-- [[Target]]' },
      { headers: gmHeaders },
    );
    NoteService.reindexTree(gmTree());
    const backlinks = await notes()({ noteId: target }).backlinks.get({ headers: gmHeaders });
    expect(backlinks.data).toEqual([]);
    const rows = db.query('SELECT 1 FROM note_link WHERE source_id = ?').all(lua.data?.id ?? '');
    expect(rows).toEqual([]);
  });

  test('resolves compound extensions to the longest match', async () => {
    const entry = await send(text('x.cmake.in', 'a'), 'x.cmake.in', { parentPath: '/' });
    expect(entry.data).toMatchObject({ path: '/x.cmake.in', name: 'x' });
  });
});
