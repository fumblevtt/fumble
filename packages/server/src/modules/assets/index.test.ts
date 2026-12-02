import { STORAGE } from '@server/config/storage';
import { PlayerAuthentication } from '@server/auth/player';
import { Permission } from '@fumblevtt/shared';
import { createRoomFixture, getTestDatabase, playerCookie } from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import Elysia from 'elysia';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { AssetsController } from './index';

const db = getTestDatabase();

const app = new Elysia({ prefix: '/api' }).use(AssetsController);

async function getAsset(path: string, cookie?: string): Promise<{ status: number; body: Blob }> {
  const headers = new Headers();
  if (cookie) headers.set('cookie', cookie);
  const res = await app.handle(new Request(`http://localhost/api/assets/${path}`, { headers }));
  const body = await res.blob();
  return { status: res.status, body };
}

describe('AssetsController', () => {
  let roomId: string;
  let roomDir: string;
  let authCookie: string;

  beforeEach(async () => {
    const fixture = createRoomFixture(db);
    roomId = fixture.roomId;
    roomDir = STORAGE.getRoomRoot(roomId);
    mkdirSync(join(roomDir, 'notes'), { recursive: true });
    authCookie = playerCookie(
      await PlayerAuthentication.signAccessToken({
        userId: fixture.ownerId,
        roomId,
        name: 'Player',
        role: Permission.Player,
      }),
    );
  });

  afterEach(() => {
    db.run('DELETE FROM room');
    db.run('DELETE FROM scene');
    db.run('DELETE FROM accounts');
    db.run('DELETE FROM account_room');
    db.run('DELETE FROM player');
    rmSync(roomDir, { recursive: true, force: true });
  });

  describe('GET /api/rooms/:id/assets/:file', () => {
    const getRoomAsset = async (file: string, cookie?: string) => {
      const headers = new Headers();
      if (cookie) headers.set('cookie', cookie);
      return app.handle(
        new Request(`http://localhost/api/rooms/${roomId}/assets/${file}`, { headers }),
      );
    };

    test("serves the room's image under the path the invite cookie is sent to", async () => {
      writeFileSync(join(roomDir, 'image.png'), 'image');
      const response = await getRoomAsset('image.png', authCookie);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('image');
    });

    test('needs access to the room', async () => {
      writeFileSync(join(roomDir, 'image.png'), 'image');
      expect((await getRoomAsset('image.png')).status).toBe(401);
    });

    test("does not serve the room's notes", async () => {
      writeFileSync(join(roomDir, 'notes', 'Secret.md'), 'secret');
      expect((await getRoomAsset('notes%2FSecret.md', authCookie)).status).not.toBe(200);
    });
  });

  describe('GET /api/assets/:id/:file', () => {
    test("serves the room's image", async () => {
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
      writeFileSync(join(roomDir, 'image.png'), bytes);

      const { status, body } = await getAsset(`${roomId}/image.png`, authCookie);

      expect(status).toBe(200);
      expect(new Uint8Array(await body.arrayBuffer())).toEqual(bytes);
    });

    test('needs access to the room', async () => {
      writeFileSync(join(roomDir, 'image.png'), 'image');

      expect((await getAsset(`${roomId}/image.png`)).status).toBe(401);
    });

    test('returns 404 for a missing file', async () => {
      expect((await getAsset(`${roomId}/nonexistent.png`, authCookie)).status).toBe(404);
    });

    test("does not serve the room's notes or scenes", async () => {
      writeFileSync(join(roomDir, 'notes', 'Secret.md'), 'secret');

      expect((await getAsset(`${roomId}/notes/Secret.md`, authCookie)).status).toBe(404);
      expect((await getAsset(`${roomId}/notes`, authCookie)).status).toBe(404);
    });

    test('does not serve files outside the room', async () => {
      const outside = join(roomDir, '..', `${roomId}-outside.txt`);
      writeFileSync(outside, 'outside');
      try {
        const { status } = await getAsset(`${roomId}/..%2F${roomId}-outside.txt`, authCookie);
        expect([400, 404]).toContain(status);
      } finally {
        rmSync(outside, { force: true });
      }
    });
  });
});
