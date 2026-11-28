import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { createFileTree } from '@server/storage/file-tree';
import { validatePath } from '@server/utils/path';
import { NoteStore } from '@server/store/notes';
import type { NoteWithContentDTO } from './model';
import { readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Notes are plain markdown files (usable as an Obsidian vault); a note row gives each one a stable id.

const toRelative = (roomId: string, file: string) =>
  `/${relative(STORAGE.getNoteDir(roomId), file).split(sep).join('/')}`;

const tree = createFileTree({
  kind: 'note',
  root: (roomId) => STORAGE.getNoteDir(roomId),
  extension: '.md',
  emptyContent: '',
  nameRule: {
    // These would break [[links]].
    forbidden: /[[\]|#^]/,
    message: 'Name cannot contain any of [ ] | # ^',
  },
  // Notes may be deleted outside the app, e.g. in Obsidian.
  pruneRows: true,
  afterDelete: async (roomId, ids) => NoteStore.forget(roomId, ids),
  rows: {
    list: (roomId) =>
      db
        .query<{ id: string; filePath: string }, { $roomId: string }>(
          `SELECT id, filePath FROM note WHERE room_id = $roomId`,
        )
        .all({ $roomId: roomId })
        .map((row) => ({
          id: row.id,
          file: join(STORAGE.getNoteDir(roomId), ...validatePath(row.filePath)),
        })),
    insert: (roomId, { id, file }) => {
      db.query(`INSERT INTO note (id, room_id, filePath) VALUES ($id, $roomId, $filePath)`).run({
        $id: id,
        $roomId: roomId,
        $filePath: toRelative(roomId, file),
      });
    },
    relocate: (roomId, { id, file }) => {
      db.query(
        `UPDATE note SET filePath = $filePath, updated_at = unixepoch('subsec')
         WHERE id = $id AND room_id = $roomId`,
      ).run({ $filePath: toRelative(roomId, file), $id: id, $roomId: roomId });
    },
    delete: (roomId, ids) => {
      for (const id of ids) {
        db.query(`DELETE FROM note WHERE id = $id AND room_id = $roomId`).run({
          $id: id,
          $roomId: roomId,
        });
      }
    },
  },
});

export abstract class NoteService {
  static readonly tree = tree;

  static getById({ roomId, noteId }: { roomId: string; noteId: string }): NoteWithContentDTO {
    return {
      ...tree.getEntryById(roomId, noteId),
      id: noteId,
      content: readFileSync(tree.getFileById(roomId, noteId), 'utf8'),
    };
  }

  static save({ roomId, noteId, content }: { roomId: string; noteId: string; content: string }) {
    const entry = tree.write(roomId, noteId, content);
    db.query(
      `UPDATE note SET updated_at = unixepoch('subsec') WHERE id = $id AND room_id = $roomId`,
    ).run({ $id: noteId, $roomId: roomId });
    return entry;
  }
}
