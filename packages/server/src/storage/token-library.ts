import {
  createPlayerTokenTemplate,
  DEFAULT_CROP,
  DEFAULT_TOKEN,
  displayName,
  type LayeredElement,
  Permission,
  type TokenLibraryEntry,
  type TokenTemplate,
  tokenAppearance,
  tokenFileId,
  userColor,
} from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { ResourceNotFoundError } from '@server/exceptions';
import { tokenValidator } from '@server/modules/token/model';
import { createFileTree, type TreeRow } from './file-tree';
import { imageTypeOf } from '@server/utils/image-format';
import { existsSync, readFileSync } from 'node:fs';
import { basename, relative, sep } from 'node:path';

const relativePath = (roomId: string, file: string) =>
  relative(STORAGE.getTokenDir(roomId), file).split(sep).join('/');

const rows = {
  list: (roomId: string): TreeRow[] =>
    db
      .query<{ id: string; filePath: string }, [string]>(
        'SELECT id, filePath FROM token WHERE room_id = ?',
      )
      .all(roomId)
      .map((row) => ({ id: row.id, file: STORAGE.resolve(roomId, 'tokens', row.filePath) })),
  insert: (roomId: string, { id, file }: TreeRow) => {
    db.query('INSERT INTO token (id, room_id, filePath) VALUES (?, ?, ?)').run(
      id,
      roomId,
      relativePath(roomId, file),
    );
  },
  relocate: (roomId: string, { id, file }: TreeRow) => {
    db.query('UPDATE token SET filePath = ? WHERE id = ? AND room_id = ?').run(
      relativePath(roomId, file),
      id,
      roomId,
    );
  },
  delete: (roomId: string, ids: string[]) => {
    for (const id of ids) {
      db.query('DELETE FROM token WHERE id = ? AND room_id = ?').run(id, roomId);
    }
  },
};

const tree = createFileTree({
  kind: 'token',
  root: (roomId) => STORAGE.getTokenDir(roomId),
  extension: '.token.json',
  emptyContent: JSON.stringify(DEFAULT_TOKEN),
  rows,
  pruneRows: true,
});

type PlayerRow = {
  id: string;
  name: string;
  alias: string | null;
  avatar: string | null;
  color: string | null;
  permission: string;
};

const playerRow = (roomId: string, playerId: string) =>
  db
    .query<PlayerRow, [string, string]>(
      'SELECT id, name, alias, avatar, color, permission FROM player WHERE id = ? AND room_id = ?',
    )
    .get(playerId, roomId);

function avatarImage(roomId: string, avatar: string) {
  const path = STORAGE.getAvatarPath(roomId, avatar);
  const mimeType = imageTypeOf(path);
  const image =
    mimeType && existsSync(path)
      ? `data:${mimeType};base64,${readFileSync(path).toString('base64')}`
      : null;
  if (image && tokenValidator.Check({ ...DEFAULT_TOKEN, name: 'Token', image })) return image;
  console.warn(`Token portrait ${avatar} in room ${roomId} is missing or not usable`);
  return null;
}

export abstract class TokenLibrary {
  static readonly tree = tree;

  static get(roomId: string, id: string): TokenTemplate {
    const token = this.find(roomId, id);
    if (!token) throw new ResourceNotFoundError('Token not found');
    return token;
  }

  static async list(roomId: string): Promise<TokenLibraryEntry[]> {
    return (await tree.list(roomId)).map((entry) => ({
      ...entry,
      token: entry.id ? this.find(roomId, entry.id) : null,
    }));
  }

  static find(roomId: string, id: string): TokenTemplate | null {
    const file = tree.findFileById(roomId, id);
    if (!file) return null;
    let content: unknown;
    try {
      content = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
    if (typeof content !== 'object' || content === null) return null;
    const token = { playerId: null, ...content, name: basename(file, tree.extension) };
    if (!tokenValidator.Check(token)) return null;
    const player = token.playerId ? playerRow(roomId, token.playerId) : null;
    return player ? this.withPlayerAppearance(roomId, token, player) : token;
  }

  private static withPlayerAppearance(
    roomId: string,
    token: TokenTemplate,
    player: PlayerRow,
  ): TokenTemplate {
    return {
      ...token,
      name: displayName(player),
      image: player.avatar ? avatarImage(roomId, player.avatar) : null,
      crop: DEFAULT_CROP,
      ringColor: userColor(player),
    };
  }

  static project(roomId: string, element: LayeredElement): LayeredElement {
    const placed = element.customData?.token;
    if (!placed) return this.migrate(roomId, element);
    const template = placed.templateId ? this.find(roomId, placed.templateId) : null;
    const token = {
      templateId: template ? placed.templateId : null,
      appearance: template ? tokenAppearance(template) : placed.appearance,
    };
    return {
      ...element,
      ...(element.type === 'image' && { fileId: tokenFileId(element.id) }),
      customData: { ...element.customData, token },
    };
  }

  private static migrate(roomId: string, element: LayeredElement): LayeredElement {
    if (element.type !== 'image' || !element.fileId?.startsWith('token:')) return element;
    const playerId = element.fileId.slice('token:'.length).split(':')[0];
    const id = `legacy-${playerId}`;
    let template = this.find(roomId, id);
    if (!template) {
      const player = playerRow(roomId, playerId ?? '');
      if (!player) {
        console.warn(`Migrating token for missing participant ${playerId} in room ${roomId}`);
      }
      const created: TokenTemplate = player
        ? {
            ...createPlayerTokenTemplate(
              player,
              player.avatar ? avatarImage(roomId, player.avatar) : null,
            ),
            playerId: player.permission === Permission.Player ? player.id : null,
          }
        : { ...DEFAULT_TOKEN, name: 'Token' };
      const safeName = created.name.replace(/[/\\]/g, '-').replace(/^\.+/, '').trim() || 'Token';
      rows.delete(roomId, [id]);
      const entry = tree.create(roomId, {
        id,
        name: tree.freeName(roomId, safeName),
        content: JSON.stringify(created),
      });
      template = { ...created, name: entry.name };
    }
    return {
      ...element,
      fileId: tokenFileId(element.id),
      customData: {
        ...element.customData,
        token: { templateId: id, appearance: tokenAppearance(template) },
      },
    };
  }

  static save(roomId: string, id: string, token: TokenTemplate) {
    const entry = tree.getEntryById(roomId, id);
    if (!token.playerId && entry.name !== token.name.trim()) {
      tree.rename(roomId, { path: entry.path, name: token.name });
    }
    tree.write(roomId, id, JSON.stringify(token));
    return { ...tree.getEntryById(roomId, id), token: this.get(roomId, id) };
  }
}
