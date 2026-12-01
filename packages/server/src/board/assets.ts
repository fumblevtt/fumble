import { boardActorJson, isRoomAdmin } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { BadRequestError } from '@server/exceptions';
import { PlayerService } from '@server/modules/player/service';
import { SocketStore } from '@server/store/socket';
import { imageExtensions, imageFormat } from '@server/utils/image-format';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { rename, stat, writeFile } from 'node:fs/promises';
import { boardActorOf, type UserKey } from './actor';
import { SceneHosts } from './scene-host';

export const BOARD_ASSET_FILE = /^[a-f0-9]{64}\.[a-z]{3,4}$/;
export const MAX_BOARD_ASSET_BYTES = 20 * 1024 * 1024;
const WEBP_QUALITY = 85;

const webpConversions = new Map<string, Promise<string | null>>();

export type StoredBoardAsset = { src: string; mime: string; hash: string; bytes: number };

export const boardAssetUrl = (roomId: string, file: string) =>
  `/api/rooms/${roomId}/board-assets/${file}`;

export abstract class BoardAssets {
  static path(roomId: string, file: string) {
    return STORAGE.resolve(roomId, 'board-assets', file);
  }

  /** Content-addressed, so storing the same image twice keeps one file. */
  static store(roomId: string, bytes: Uint8Array): StoredBoardAsset {
    const format = imageFormat(bytes.subarray(0, 16));
    if (!format || bytes.byteLength > MAX_BOARD_ASSET_BYTES) {
      throw new BadRequestError('Unsupported image');
    }
    const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
    const file = `${hash}.${format.extension}`;
    const path = this.path(roomId, file);
    if (!existsSync(path)) {
      mkdirSync(STORAGE.resolve(roomId, 'board-assets'), { recursive: true });
      writeFileSync(path, bytes);
    }
    return { src: boardAssetUrl(roomId, file), mime: format.type, hash, bytes: bytes.byteLength };
  }

  static async servedFile(roomId: string, file: string): Promise<string | null> {
    if (existsSync(this.path(roomId, file))) return file;
    const [hash, extension] = file.split('.');
    if (!hash || extension !== 'webp') return null;
    return this.webp(roomId, hash);
  }

  static webp(roomId: string, hash: string): Promise<string | null> {
    const key = `${roomId}/${hash}`;
    const running = webpConversions.get(key);
    if (running) return running;
    const conversion = this.convertToWebp(roomId, hash);
    webpConversions.set(key, conversion);
    void conversion.then((file) => {
      if (!file || file.endsWith('.webp')) webpConversions.delete(key);
    });
    return conversion;
  }

  private static async convertToWebp(roomId: string, hash: string): Promise<string | null> {
    const webpFile = `${hash}.webp`;
    if (existsSync(this.path(roomId, webpFile))) return webpFile;
    const original = imageExtensions
      .map((extension) => `${hash}.${extension}`)
      .find((file) => existsSync(this.path(roomId, file)));
    if (!original) return null;
    try {
      const originalPath = this.path(roomId, original);
      const [bytes, { size }] = await Promise.all([
        new Bun.Image(originalPath).webp({ quality: WEBP_QUALITY }).bytes(),
        stat(originalPath),
      ]);
      if (bytes.byteLength >= size) return original;
      const target = this.path(roomId, webpFile);
      const temporary = `${target}.${crypto.randomUUID()}.tmp`;
      await writeFile(temporary, bytes);
      await rename(temporary, target);
      return webpFile;
    } catch {
      return original;
    }
  }

  static storeDataUrl(roomId: string, dataUrl: string): StoredBoardAsset | null {
    const [, encoded] = dataUrl.split(',');
    if (!encoded) return null;
    try {
      return this.store(roomId, Buffer.from(encoded, 'base64'));
    } catch {
      return null;
    }
  }

  /** Admins read every file; others only renditions of assets they can see in a scene they show. */
  static async canRead(user: UserKey, file: string): Promise<boolean> {
    const actor = boardActorOf(user);
    if (isRoomAdmin(actor.role)) return true;
    const [hash] = file.split('.');
    const prefix = boardAssetUrl(user.roomId, `${hash}.`);
    const sceneIds = new Set(
      SocketStore.getSockets(user).flatMap((socket) =>
        socket.data.sceneId ? [socket.data.sceneId] : [],
      ),
    );
    const sceneId = PlayerService.get(user)?.sceneId;
    if (sceneId) sceneIds.add(sceneId);

    for (const id of sceneIds) {
      const host = await SceneHosts.load(user.roomId, id);
      const visible = host.editor.assets.referencedBy({
        visibleTo: boardActorJson(actor),
        includeHidden: true,
      });
      if (visible.some((assetId) => host.editor.assets.get(assetId)?.src?.startsWith(prefix))) {
        return true;
      }
    }
    return false;
  }
}
