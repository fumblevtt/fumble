import {
  isNoteDocument,
  isNoteImage,
  isNoteMarkdown,
  NOTE_ASSETS_FOLDER,
  NOTE_TEXT_EXTENSIONS,
  isRoomAdmin,
  type LinkableEntry,
  type NoteLinkKind,
  parseNoteLinks,
  resolveNoteLink,
  splitNoteFileName,
  type TreeEntry,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import {
  BadRequestError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { createFileTree } from '@server/storage/file-tree';
import { TRASH_FOLDER } from '@server/storage/trash';
import { imageExtensions, imageFormat } from '@server/utils/image-format';
import { validatePath } from '@server/utils/path';
import { NoteStore } from '@server/store/notes';
import { playerAndAdminSocketIds, socketServerRef } from '@server/socket-server';
import type { NoteTreeDTO, NoteWithContentDTO } from './model';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Notes are plain markdown files (each owner's folder is usable as an Obsidian vault); a note row gives each one a stable id.

export type NoteTreeKey = { roomId: string; ownerId: string };
export type NoteAccess = 'view' | 'edit';

const rootOf = ({ roomId, ownerId }: NoteTreeKey) => STORAGE.getNoteDir(roomId, ownerId);
const toRelative = (key: NoteTreeKey, file: string) =>
  `/${relative(rootOf(key), file).split(sep).join('/')}`;

const tree = createFileTree<NoteTreeKey>({
  kind: 'note',
  root: rootOf,
  extension: [
    '.md',
    ...NOTE_TEXT_EXTENSIONS.filter((extension) => extension !== 'md')
      .toSorted((a, b) => b.length - a.length)
      .map((extension) => `.${extension}`),
    ...imageExtensions.map((extension) => `.${extension}`),
  ],
  emptyContent: '',
  nameRule: {
    // These would break [[links]].
    forbidden: /[[\]|#^]/,
    message: 'Name cannot contain any of [ ] | # ^',
  },
  // Notes may be deleted outside the app, e.g. in Obsidian.
  pruneRows: true,
  afterDelete: async (key, ids) => NoteStore.forget(key.roomId, ids),
  beforeCopy: async (key, ids) => {
    for (const noteId of ids) NoteStore.save({ roomId: key.roomId, noteId });
  },
  beforeTrash: (key, ids) => {
    for (const noteId of ids) NoteStore.save({ roomId: key.roomId, noteId });
    NoteStore.forget(key.roomId, ids);
    for (const id of ids) {
      db.query('DELETE FROM note_link WHERE source_id = $id').run({ $id: id });
    }
  },
  rows: {
    list: (key) =>
      db
        .query<{ id: string; filePath: string }, { $roomId: string; $ownerId: string }>(
          `SELECT id, filePath FROM note WHERE room_id = $roomId AND owner_id = $ownerId`,
        )
        .all({ $roomId: key.roomId, $ownerId: key.ownerId })
        .map((row) => ({ id: row.id, file: join(rootOf(key), ...validatePath(row.filePath)) })),
    insert: (key, { id, file }) => {
      db.query(
        `INSERT INTO note (id, room_id, owner_id, filePath) VALUES ($id, $roomId, $ownerId, $filePath)`,
      ).run({
        $id: id,
        $roomId: key.roomId,
        $ownerId: key.ownerId,
        $filePath: toRelative(key, file),
      });
    },
    relocate: (key, { id, file }) => {
      db.query(
        `UPDATE note SET filePath = $filePath, owner_id = $ownerId, updated_at = unixepoch('subsec')
         WHERE id = $id AND room_id = $roomId`,
      ).run({
        $filePath: toRelative(key, file),
        $ownerId: key.ownerId,
        $id: id,
        $roomId: key.roomId,
      });
    },
    delete: (key, ids) => {
      for (const id of ids) {
        db.query(`DELETE FROM note_link WHERE source_id = $id OR target_id = $id`).run({ $id: id });
        db.query(`DELETE FROM note WHERE id = $id AND room_id = $roomId`).run({
          $id: id,
          $roomId: key.roomId,
        });
      }
    },
  },
});

export type NoteFile = LinkableEntry & { id: string };
export type NoteBacklink = {
  id: string;
  name: string;
  path: string;
  playerId: string;
  snippets: string[];
};

const SNIPPET_LENGTH = 200;
const indexedRooms = new Set<string>();

export function notifyNotesChanged(roomId: string, ownerId: string): void {
  const ids = playerAndAdminSocketIds(roomId, ownerId);
  if (ids.length) socketServerRef.current?.to(ids).emit(WebsocketEvents.NOTES_UPDATE);
}

const LIVE = `filePath NOT LIKE '/${TRASH_FOLDER}/%'`;

const filesOf = ({ roomId, ownerId }: NoteTreeKey): NoteFile[] =>
  db
    .query<{ id: string; filePath: string }, { $roomId: string; $ownerId: string }>(
      `SELECT id, filePath FROM note WHERE room_id = $roomId AND owner_id = $ownerId AND ${LIVE}`,
    )
    .all({ $roomId: roomId, $ownerId: ownerId })
    .map((row) => ({ id: row.id, path: row.filePath, isFolder: false }));

const ownersOf = (roomId: string, noteIds: readonly string[]) =>
  noteIds.flatMap(
    (id) =>
      db
        .query<{ owner_id: string }, { $id: string; $roomId: string }>(
          'SELECT owner_id FROM note WHERE id = $id AND room_id = $roomId',
        )
        .get({ $id: id, $roomId: roomId })?.owner_id ?? [],
  );

const roomNoteIds = (roomId: string) =>
  new Set(
    db
      .query<{ id: string }, { $roomId: string }>(
        `SELECT id FROM note WHERE room_id = $roomId AND ${LIVE}`,
      )
      .all({ $roomId: roomId })
      .map((row) => row.id),
  );

function readContent(key: NoteTreeKey, noteId: string): string | null {
  const path = filesOf(key).find((file) => file.id === noteId)?.path;
  if (!path || !isNoteMarkdown(path)) return null;
  const live = NoteStore.peek({ roomId: key.roomId, noteId });
  if (live !== null) return live;
  const file = tree.findFileById(key, noteId);
  return file ? readFileSync(file, 'utf8') : null;
}

function resolvedLinks(key: NoteTreeKey, source: NoteFile, content: string) {
  const files = filesOf(key);
  const roomIds = roomNoteIds(key.roomId);
  return parseNoteLinks(content).flatMap((link) => {
    if (link.syntax === 'app') {
      const id = /([\w-]+)$/.exec(link.target)?.[1];
      return id && roomIds.has(id) ? [{ link, targetId: id }] : [];
    }
    const target = resolveNoteLink(files, link, source.path);
    return target ? [{ link, targetId: target.id }] : [];
  });
}

function linkRows(sourceId: string) {
  return db
    .query<{ target_id: string; kind: NoteLinkKind }, { $id: string }>(
      'SELECT target_id, kind FROM note_link WHERE source_id = $id',
    )
    .all({ $id: sourceId })
    .map((row) => `${row.kind}:${row.target_id}`);
}

function indexNote(key: NoteTreeKey, source: NoteFile, content: string): string[] {
  const before = linkRows(source.id);
  const links = resolvedLinks(key, source, content);
  db.transaction(() => {
    db.query('DELETE FROM note_link WHERE source_id = $id').run({ $id: source.id });
    for (const { link, targetId } of links) {
      db.query(
        `INSERT OR IGNORE INTO note_link (source_id, target_id, kind) VALUES ($source, $target, $kind)`,
      ).run({ $source: source.id, $target: targetId, $kind: link.kind });
    }
  })();
  const after = linkRows(source.id);
  const changed = [
    ...before.filter((row) => !after.includes(row)),
    ...after.filter((row) => !before.includes(row)),
  ];
  return changed.map((row) => row.slice(row.indexOf(':') + 1));
}

const isAdmin = (roomId: string, userId: string) => isRoomAdmin(getCurrentRole({ userId, roomId }));

const playerExists = (roomId: string, playerId: string) =>
  getCurrentRole({ userId: playerId, roomId }) !== null;

function ownerOf(roomId: string, noteId: string): string {
  const row = db
    .query<{ owner_id: string }, { $id: string; $roomId: string }>(
      'SELECT owner_id FROM note WHERE id = $id AND room_id = $roomId',
    )
    .get({ $id: noteId, $roomId: roomId });
  if (!row) throw new ResourceNotFoundError('Note not found');
  return row.owner_id;
}

const NUL = 0;

function assertText(file: Uint8Array, name: string) {
  if (!NOTE_TEXT_EXTENSIONS.some((extension) => name.endsWith(`.${extension}`))) {
    throw new BadRequestError('Unsupported file type');
  }
  if (file.includes(NUL)) throw new BadRequestError('Text files cannot contain NUL bytes');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    throw new BadRequestError('Text files must be UTF-8');
  }
}

export abstract class NoteService {
  static readonly tree = tree;

  /** The one check for who may see or change notes; today their owner and gamemasters may do both. */
  static mayAccess(roomId: string, ownerId: string, userId: string, _access: NoteAccess): boolean {
    return playerExists(roomId, userId) && (ownerId === userId || isAdmin(roomId, userId));
  }

  static access(roomId: string, noteId: string, userId: string, access: NoteAccess): NoteTreeKey {
    if (!playerExists(roomId, userId)) throw new UnauthorizedError();
    const ownerId = ownerOf(roomId, noteId);
    if (!this.mayAccess(roomId, ownerId, userId, access)) throw new ForbiddenError();
    return { roomId, ownerId };
  }

  static canAccess(roomId: string, noteId: string, userId: string, access: NoteAccess): boolean {
    try {
      this.access(roomId, noteId, userId, access);
      return true;
    } catch {
      return false;
    }
  }

  /** The tree a user changes: their own, or any player's for gamemasters. */
  static treeOf(roomId: string, userId: string, ownerId = userId): NoteTreeKey {
    if (!playerExists(roomId, userId)) throw new UnauthorizedError();
    if (!playerExists(roomId, ownerId)) throw new ResourceNotFoundError('Player not found');
    if (!this.mayAccess(roomId, ownerId, userId, 'edit')) {
      throw new ForbiddenError("Only gamemasters and assistants change other players' notes");
    }
    return { roomId, ownerId };
  }

  static async listTrees(roomId: string, userId: string): Promise<NoteTreeDTO[]> {
    if (!playerExists(roomId, userId)) throw new UnauthorizedError();
    const players = db
      .query<{ id: string; name: string }, { $roomId: string }>(
        `SELECT id, name FROM player WHERE room_id = $roomId ORDER BY created_at`,
      )
      .all({ $roomId: roomId })
      .filter((player) => this.mayAccess(roomId, player.id, userId, 'view'));
    return Promise.all(
      players.map(async (player) => ({
        playerId: player.id,
        playerName: player.name,
        entries: await tree.list({ roomId, ownerId: player.id }),
      })),
    );
  }

  static getById({ roomId, noteId }: { roomId: string; noteId: string }): NoteWithContentDTO {
    const key = { roomId, ownerId: ownerOf(roomId, noteId) };
    if (!isNoteDocument(tree.getFileById(key, noteId))) {
      throw new BadRequestError('Not a note');
    }
    return {
      ...tree.getEntryById(key, noteId),
      id: noteId,
      playerId: key.ownerId,
      content: readFileSync(tree.getFileById(key, noteId), 'utf8'),
    };
  }

  static attachmentFile(roomId: string, noteId: string, userId: string) {
    const key = this.access(roomId, noteId, userId, 'view');
    const file = tree.getFileById(key, noteId);
    if (!isNoteImage(file)) throw new BadRequestError('Not an image');
    return file;
  }

  static create(
    key: NoteTreeKey,
    input: { name: string; parentPath?: string | null; isFolder?: boolean; content?: string },
  ): TreeEntry {
    if (input.isFolder) return tree.create(key, input);
    const { stem, extension } = splitNoteFileName(input.name.trim());
    return tree.create(key, { ...input, name: stem, fileExtension: `.${extension}` });
  }

  static rename(key: NoteTreeKey, { path, name }: { path: string; name: string }): TreeEntry {
    const trimmed = name.trim();
    if (!filesOf(key).some((file) => file.path === path)) {
      return tree.rename(key, { path, name: trimmed });
    }
    if (!isNoteDocument(path)) {
      const extension = path.slice(path.lastIndexOf('.'));
      const stem = trimmed.toLowerCase().endsWith(extension.toLowerCase())
        ? trimmed.slice(0, -extension.length)
        : trimmed;
      return tree.rename(key, { path, name: stem });
    }
    const { stem, extension } = splitNoteFileName(trimmed);
    return tree.rename(key, { path, name: stem, fileExtension: `.${extension}` });
  }

  static uploadFile(
    key: NoteTreeKey,
    { file, name, parentPath }: { file: Uint8Array; name: string; parentPath?: string | null },
  ): TreeEntry {
    const folder = parentPath ?? `/${NOTE_ASSETS_FOLDER}`;
    const format = imageFormat(file.subarray(0, 16));
    const target = format
      ? { stem: name, extension: format.extension }
      : splitNoteFileName(name.trim());
    if (!format) assertText(file, name);
    if (!parentPath) {
      mkdirSync(join(rootOf(key), NOTE_ASSETS_FOLDER), { recursive: true });
    }
    const fileExtension = `.${target.extension}`;
    return tree.create(key, {
      name: tree.freeName(key, target.stem, { parentPath: folder, fileExtension }),
      parentPath: folder,
      content: file,
      fileExtension,
    });
  }

  static async deleteWithOrphans(
    key: NoteTreeKey,
    path: string,
    owner?: string,
  ): Promise<{ orphanedAttachments: TreeEntry[]; trashId: string | null }> {
    this.ensureRoomIndexed(key.roomId);
    const deleted = new Set(
      filesOf(key)
        .filter((file) => file.path === path || file.path.startsWith(`${path}/`))
        .map((file) => file.id),
    );
    const embedded = new Set(
      [...deleted].flatMap((id) =>
        db
          .query<{ target_id: string }, { $id: string }>(
            `SELECT target_id FROM note_link WHERE source_id = $id AND kind = 'embed'`,
          )
          .all({ $id: id })
          .map((row) => row.target_id),
      ),
    );
    const trashId = owner ? tree.trash(key, { path }, owner) : null;
    if (!owner) await tree.delete(key, { path });
    const files = new Map(filesOf(key).map((file) => [file.id, file]));
    const orphanedAttachments = [...embedded].flatMap((id) => {
      const file = files.get(id);
      if (!file || deleted.has(id) || !isNoteImage(file.path)) return [];
      const used = db
        .query<{ found: number }, { $id: string }>(
          'SELECT 1 AS found FROM note_link WHERE target_id = $id LIMIT 1',
        )
        .get({ $id: id });
      return used ? [] : [tree.getEntryById(key, id)];
    });
    return { orphanedAttachments, trashId };
  }

  static files(key: NoteTreeKey): NoteFile[] {
    return filesOf(key);
  }

  static content(key: NoteTreeKey, noteId: string): string | null {
    return readContent(key, noteId);
  }

  static resolvedLinks(key: NoteTreeKey, source: NoteFile, content: string) {
    return resolvedLinks(key, source, content);
  }

  static reindexTree(key: NoteTreeKey): void {
    for (const file of filesOf(key)) {
      const content = readContent(key, file.id);
      if (content !== null) indexNote(key, file, content);
    }
  }

  static ensureRoomIndexed(roomId: string): void {
    if (indexedRooms.has(roomId)) return;
    const owners = db
      .query<{ owner_id: string }, { $roomId: string }>(
        'SELECT DISTINCT owner_id FROM note WHERE room_id = $roomId',
      )
      .all({ $roomId: roomId });
    for (const { owner_id } of owners) this.reindexTree({ roomId, ownerId: owner_id });
    indexedRooms.add(roomId);
  }

  static backlinks(roomId: string, noteId: string, userId: string): NoteBacklink[] {
    this.access(roomId, noteId, userId, 'view');
    this.ensureRoomIndexed(roomId);
    const sources = db
      .query<{ id: string; owner_id: string }, { $target: string; $roomId: string }>(
        `SELECT DISTINCT note.id, note.owner_id FROM note_link
         JOIN note ON note.id = note_link.source_id
         WHERE note_link.target_id = $target AND note.room_id = $roomId`,
      )
      .all({ $target: noteId, $roomId: roomId })
      .filter((row) => this.mayAccess(roomId, row.owner_id, userId, 'view'));
    return sources.flatMap((row) => {
      const key = { roomId, ownerId: row.owner_id };
      const file = filesOf(key).find((candidate) => candidate.id === row.id);
      const content = readContent(key, row.id);
      if (!file || content === null || !tree.findFileById(key, row.id)) return [];
      const lines = resolvedLinks(key, file, content)
        .filter(({ targetId }) => targetId === noteId)
        .map(({ link }) => {
          const start = content.lastIndexOf('\n', link.from - 1) + 1;
          const end = content.indexOf('\n', link.from);
          return content
            .slice(start, end < 0 ? undefined : end)
            .trim()
            .slice(0, SNIPPET_LENGTH);
        });
      const entry = tree.getEntryById(key, row.id);
      return [
        {
          id: row.id,
          name: entry.name,
          path: entry.path,
          playerId: row.owner_id,
          snippets: [...new Set(lines)],
        },
      ];
    });
  }

  static save({
    roomId,
    noteId,
    content,
  }: {
    roomId: string;
    noteId: string;
    content: string;
  }): TreeEntry {
    const key = { roomId, ownerId: ownerOf(roomId, noteId) };
    const entry = tree.write(key, noteId, content);
    db.query(
      `UPDATE note SET updated_at = unixepoch('subsec') WHERE id = $id AND room_id = $roomId`,
    ).run({ $id: noteId, $roomId: roomId });
    const source = filesOf(key).find((file) => file.id === noteId);
    const changed = source && isNoteMarkdown(source.path) ? indexNote(key, source, content) : [];
    if (changed.length) {
      for (const owner of new Set([key.ownerId, ...ownersOf(roomId, changed)])) {
        notifyNotesChanged(roomId, owner);
      }
    }
    return entry;
  }
}
