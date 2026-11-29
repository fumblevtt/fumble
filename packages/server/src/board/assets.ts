import { boardActorJson, isRoomAdmin } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { BadRequestError } from '@server/exceptions';
import { PlayerService } from '@server/modules/player/service';
import { SocketStore } from '@server/store/socket';
import { imageFormat } from '@server/utils/image-format';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { boardActorOf, type UserKey } from './actor';
import { SceneHosts } from './scene-host';

export const BOARD_ASSET_FILE = /^[a-f0-9]{64}\.[a-z]{3,4}$/;
export const MAX_BOARD_ASSET_BYTES = 20 * 1024 * 1024;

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

  static storeDataUrl(roomId: string, dataUrl: string): StoredBoardAsset | null {
    const [, encoded] = dataUrl.split(',');
    if (!encoded) return null;
    try {
      return this.store(roomId, Buffer.from(encoded, 'base64'));
    } catch {
      return null;
    }
  }

  /** Admins read every file; others only files of assets they can see in a scene they show. */
  static async canRead(user: UserKey, file: string): Promise<boolean> {
    const actor = boardActorOf(user);
    if (isRoomAdmin(actor.role)) return true;
    const src = boardAssetUrl(user.roomId, file);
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
      if (visible.some((assetId) => host.editor.assets.get(assetId)?.src === src)) return true;
    }
    return false;
  }
}
