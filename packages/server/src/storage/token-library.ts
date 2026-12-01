import {
  DEFAULT_CROP,
  DEFAULT_TOKEN,
  displayName,
  type TokenLibraryEntry,
  type TreeEntry,
  type TokenTemplate,
  userColor,
} from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { ResourceNotFoundError } from '@server/exceptions';
import { tokenValidator } from '@server/modules/token/model';
import { createFileTree, type TreeRow } from './file-tree';
import { TRASH_FOLDER } from './trash';
import { imageTypeOf } from '@server/utils/image-format';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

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
  afterDelete: async (roomId) => {
    const { TokenService } = await import('@server/modules/token/service');
    await TokenService.refreshInstances(roomId);
  },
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

  static isTrashed(roomId: string, id: string): boolean {
    const trash = join(STORAGE.getTokenDir(roomId), TRASH_FOLDER) + sep;
    return rows.list(roomId).some((row) => row.id === id && row.file.startsWith(trash));
  }

  static async copy(
    roomId: string,
    body: { path: string; parentPath: string },
  ): Promise<TokenLibraryEntry> {
    const copied = await tree.copy(roomId, body);
    const prefix = `${copied.path}/`;
    for (const entry of await tree.list(roomId)) {
      if (!entry.id || (entry.path !== copied.path && !entry.path.startsWith(prefix))) continue;
      this.unlinkPlayer(roomId, entry.id);
    }
    return this.withToken(roomId, copied);
  }

  static withToken(roomId: string, entry: TreeEntry): TokenLibraryEntry {
    return { ...entry, token: entry.id ? this.find(roomId, entry.id) : null };
  }

  private static unlinkPlayer(roomId: string, id: string) {
    let content: unknown;
    try {
      content = JSON.parse(readFileSync(tree.getFileById(roomId, id), 'utf8'));
    } catch {
      return;
    }
    if (typeof content !== 'object' || content === null || !('playerId' in content)) return;
    if (content.playerId === null) return;
    tree.write(roomId, id, JSON.stringify({ ...content, playerId: null }));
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

  static save(roomId: string, id: string, token: TokenTemplate) {
    const entry = tree.getEntryById(roomId, id);
    if (!token.playerId && entry.name !== token.name.trim()) {
      tree.rename(roomId, { path: entry.path, name: token.name });
    }
    tree.write(roomId, id, JSON.stringify(token));
    return { ...tree.getEntryById(roomId, id), token: this.get(roomId, id) };
  }
}
