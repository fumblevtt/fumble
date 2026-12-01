import { WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthMiddleware } from '@server/middleware';
import { noteAudience, socketServerRef } from '@server/socket-server';
import { NoteStore } from '@server/store/notes';
import { MAX_BOARD_ASSET_BYTES } from '@server/board/assets';
import { imageTypeOf } from '@server/utils/image-format';
import Elysia, { t } from 'elysia';
import { NoteModel } from './model';
import { relocateWithLinks } from './rewrite';
import { NoteService, notifyNotesChanged } from './service';

export * from './model';
export * from './service';

const path = t.String({ minLength: 1, maxLength: 4096 });
const name = t.String({ minLength: 1, maxLength: 200 });

function changedTree<T>(roomId: string, ownerId: string, result: T) {
  NoteService.reindexTree({ roomId, ownerId });
  notifyNotesChanged(roomId, ownerId);
  return result;
}

function saveContent(roomId: string, noteId: string, content: string) {
  const live = NoteStore.replace({ roomId, noteId }, content);
  if (live) {
    socketServerRef.current
      ?.to(noteAudience(roomId, noteId))
      .emit(WebsocketEvents.NOTE_UPDATES, { noteId, ...live });
  }
  const { content: _content, ...note } = NoteService.getById({ roomId, noteId });
  return note;
}

export const NotesController = new Elysia({ prefix: '/rooms/:id' })
  .use(PlayerAuthMiddleware)
  .get('/notes/', ({ profile }) => NoteService.listTrees(profile.roomId, profile.userId), {
    isPlayerAuthenticated: true,
  })
  .post(
    '/notes/',
    ({ body: { playerId, ...body }, profile }) => {
      const key = NoteService.treeOf(profile.roomId, profile.userId, playerId);
      return changedTree(profile.roomId, key.ownerId, NoteService.tree.create(key, body));
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({
        name,
        parentPath: t.Optional(t.Nullable(path)),
        isFolder: t.Optional(t.Boolean()),
        content: t.Optional(NoteModel.content),
        playerId: NoteModel.playerId,
      }),
    },
  )
  .post(
    '/notes/rename',
    ({ body: { playerId, ...body }, profile }) => {
      const key = NoteService.treeOf(profile.roomId, profile.userId, playerId);
      return changedTree(
        profile.roomId,
        key.ownerId,
        relocateWithLinks(key, () => NoteService.tree.rename(key, body)),
      );
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({ path, name, playerId: NoteModel.playerId }),
    },
  )
  .post(
    '/notes/move',
    ({ body: { playerId, ...body }, profile }) => {
      const key = NoteService.treeOf(profile.roomId, profile.userId, playerId);
      return changedTree(
        profile.roomId,
        key.ownerId,
        relocateWithLinks(key, () => NoteService.tree.move(key, body, key)),
      );
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({ path, parentPath: path, playerId: NoteModel.playerId }),
    },
  )
  .delete(
    '/notes/',
    async ({ body: { playerId, path }, profile }) => {
      const key = NoteService.treeOf(profile.roomId, profile.userId, playerId);
      const orphanedAttachments = await NoteService.deleteWithOrphans(key, path);
      return changedTree(profile.roomId, key.ownerId, { orphanedAttachments });
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({ path, playerId: NoteModel.playerId }),
    },
  )
  .get(
    '/notes/:noteId',
    ({ params, profile }) => {
      NoteService.access(profile.roomId, params.noteId, profile.userId, 'view');
      const key = { roomId: profile.roomId, noteId: params.noteId };
      const note = NoteService.getById(key);
      // The open copy may have changes not written yet.
      return { ...note, content: NoteStore.peek(key) ?? note.content };
    },
    { isPlayerAuthenticated: true },
  )
  .post(
    '/notes/attachments',
    async ({ body: { playerId, name, file }, profile }) => {
      const key = NoteService.treeOf(profile.roomId, profile.userId, playerId);
      const entry = NoteService.uploadAttachment(key, {
        file: new Uint8Array(await file.arrayBuffer()),
        name,
      });
      return changedTree(profile.roomId, key.ownerId, entry);
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({
        file: t.File({ maxSize: MAX_BOARD_ASSET_BYTES }),
        name,
        playerId: NoteModel.playerId,
      }),
    },
  )
  .get(
    '/notes/:noteId/file',
    async ({ params, profile, set, status }) => {
      const path = NoteService.attachmentFile(profile.roomId, params.noteId, profile.userId);
      const type = imageTypeOf(path);
      const file = Bun.file(path);
      if (!type || !(await file.exists())) return status(404, 'Not Found');
      set.headers['content-type'] = type;
      set.headers['content-security-policy'] = "default-src 'none'; sandbox";
      set.headers['cache-control'] = 'private, no-cache';
      return file;
    },
    { isPlayerAuthenticated: true },
  )
  .get(
    '/notes/:noteId/backlinks',
    ({ params, profile }) => NoteService.backlinks(profile.roomId, params.noteId, profile.userId),
    { isPlayerAuthenticated: true },
  )
  .put(
    '/notes/:noteId',
    ({ params, body, profile }) => {
      NoteService.access(profile.roomId, params.noteId, profile.userId, 'edit');
      return saveContent(profile.roomId, params.noteId, body.content);
    },
    {
      isPlayerAuthenticated: true,
      body: t.Object({ content: NoteModel.content }),
    },
  );
