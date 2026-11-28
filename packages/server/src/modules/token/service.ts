import {
  parseColor,
  Permission,
  type TokenAppearance,
  type TokenTemplate,
  USER_COLORS,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { db } from '@server/db/client';
import { BadRequestError } from '@server/exceptions';
import { emitElementAction, notifyRoomAdmins } from '@server/socket-server';
import { TokenLibrary } from '@server/storage/token-library';
import { RoomStore } from '@server/store/rooms';
import { PlayerService } from '../player/service';
import { tokenValidator } from './model';
import { imageFormat } from '@server/utils/image-format';

const mutations = new Map<string, Promise<void>>();

export abstract class TokenService {
  static enqueue<T>(roomId: string, operation: () => T | Promise<T>): Promise<T> {
    const result = (mutations.get(roomId) ?? Promise.resolve()).then(operation);
    const completion = result.then(
      () => undefined,
      () => undefined,
    );
    mutations.set(roomId, completion);
    void completion.then(() => {
      if (mutations.get(roomId) === completion) mutations.delete(roomId);
    });
    return result;
  }

  static settled(roomId: string) {
    return mutations.get(roomId) ?? Promise.resolve();
  }

  static async list(roomId: string) {
    await this.settled(roomId);
    await this.loadScenes(roomId);
    return TokenLibrary.list(roomId);
  }

  static validAppearance(appearance: TokenAppearance) {
    if (
      !parseColor(appearance.ringColor) &&
      !USER_COLORS.some((color) => color === appearance.ringColor)
    ) {
      return false;
    }
    if (!appearance.image) return true;
    const [header, encoded] = appearance.image.split(',');
    const format = imageFormat(Buffer.from(encoded ?? '', 'base64').subarray(0, 16));
    return !!format && header === `data:${format.type};base64`;
  }

  static validate(token: TokenTemplate, roomId: string) {
    const player = token.playerId ? PlayerService.get({ userId: token.playerId, roomId }) : null;
    if (
      !tokenValidator.Check(token) ||
      !this.validAppearance(token) ||
      (token.playerId && player?.permission !== Permission.Player)
    ) {
      throw new BadRequestError('Invalid token appearance or image');
    }
  }

  static notify(roomId: string) {
    notifyRoomAdmins(roomId, WebsocketEvents.TOKENS_UPDATE);
  }

  static create(
    roomId: string,
    body: { name: string; parentPath?: string | null; isFolder?: boolean; token?: TokenTemplate },
  ) {
    if (!body.isFolder && !body.token) throw new BadRequestError('Token appearance is required');
    if (body.token) this.validate(body.token, roomId);
    const entry = TokenLibrary.tree.create(roomId, {
      ...body,
      content: body.token ? JSON.stringify(body.token) : undefined,
    });
    this.notify(roomId);
    return { ...entry, token: entry.id ? TokenLibrary.get(roomId, entry.id) : null };
  }

  static async update(roomId: string, tokenId: string, token: TokenTemplate) {
    this.validate(token, roomId);
    const entry = TokenLibrary.save(roomId, tokenId, token);
    await this.refreshInstances(roomId);
    this.notify(roomId);
    return entry;
  }

  static async rename(roomId: string, body: { path: string; name: string }) {
    const entry = TokenLibrary.tree.rename(roomId, body);
    await this.refreshInstances(roomId);
    this.notify(roomId);
    return entry;
  }

  static playerChanged(roomId: string) {
    return this.enqueue(roomId, async () => {
      const loaded = Object.entries(RoomStore.getRoom(roomId).scenes)
        .filter(([, scene]) => scene.loaded)
        .map(([id, scene]) => ({ id, scene }));
      await this.reproject(roomId, loaded);
      this.notify(roomId);
    });
  }

  static move(roomId: string, body: { path: string; parentPath: string }) {
    const entry = TokenLibrary.tree.move(roomId, body);
    this.notify(roomId);
    return entry;
  }

  static async remove(roomId: string, path: string) {
    await TokenLibrary.tree.delete(roomId, { path });
    await this.refreshInstances(roomId);
    this.notify(roomId);
  }

  private static loadScenes(roomId: string) {
    const rows = db
      .query<{ id: string }, [string]>('SELECT id FROM scene WHERE room_id = ?')
      .all(roomId);
    return Promise.all(
      rows.map(async ({ id }) => ({
        id,
        scene: await RoomStore.loadScene({ roomId, sceneId: id }),
      })),
    );
  }

  private static async refreshInstances(roomId: string) {
    await this.reproject(roomId, await this.loadScenes(roomId));
  }

  private static async reproject(
    roomId: string,
    scenes: readonly { id: string; scene: Awaited<ReturnType<typeof RoomStore.loadScene>> }[],
  ) {
    for (const { id: sceneId, scene } of scenes) {
      let changed = false;
      for (const before of Object.values(scene.elements)) {
        if (!before.customData?.token) continue;
        const after = TokenLibrary.project(roomId, before);
        if (JSON.stringify(before) === JSON.stringify(after)) continue;
        changed = true;
        scene.elements[after.id] = after;
        emitElementAction({ roomId, sceneId }, ['create', after.id, after], before, after);
      }
      if (changed) await RoomStore.persistScene({ roomId, sceneId });
    }
  }
}
