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
  const { data, status } = await notes().attachments.post(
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
    const { status } = await notes().attachments.post(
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
