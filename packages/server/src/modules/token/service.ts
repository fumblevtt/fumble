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
import { notifyRoomAdmins } from '@server/socket-server';
import { TokenLibrary } from '@server/storage/token-library';
import { type SceneHost, SceneHosts } from '@server/board/scene-host';
import { reprojectTokens } from '@server/board/tokens';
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
    return TokenLibrary.withToken(roomId, entry);
  }

  static playerChanged(roomId: string) {
    return this.enqueue(roomId, async () => {
      this.reproject(SceneHosts.all(roomId));
      this.notify(roomId);
    });
  }

  static move(roomId: string, body: { path: string; parentPath: string }) {
    const entry = TokenLibrary.tree.move(roomId, body);
    this.notify(roomId);
    return TokenLibrary.withToken(roomId, entry);
  }

  static async copy(roomId: string, body: { path: string; parentPath: string }) {
    const entry = await TokenLibrary.copy(roomId, body);
    this.notify(roomId);
    return entry;
  }

  static async remove(roomId: string, path: string, owner?: string) {
    const trashId = owner ? TokenLibrary.tree.trash(roomId, { path }, owner) : null;
    if (!owner) await TokenLibrary.tree.delete(roomId, { path });
    this.notify(roomId);
    return trashId;
  }

  static restore(roomId: string, trashId: string) {
    const entry = TokenLibrary.tree.restore(roomId, trashId);
    this.notify(roomId);
    return TokenLibrary.withToken(roomId, entry);
  }

  private static loadScenes(roomId: string) {
    const rows = db
      .query<{ id: string }, [string]>('SELECT id FROM scene WHERE room_id = ?')
      .all(roomId);
    return Promise.all(rows.map(({ id }) => SceneHosts.load(roomId, id)));
  }

  static async refreshInstances(roomId: string) {
    this.reproject(await this.loadScenes(roomId));
  }

  private static reproject(hosts: readonly SceneHost[]) {
    for (const host of hosts) {
      if (reprojectTokens(host)) host.persist();
      SceneHosts.release(host.roomId, host.sceneId);
    }
  }
}
