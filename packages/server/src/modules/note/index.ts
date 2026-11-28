import { WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthMiddleware } from '@server/middleware';
import { noteAudience, notifyRoomAdmins, socketServerRef } from '@server/socket-server';
import { NoteStore } from '@server/store/notes';
import Elysia, { t } from 'elysia';
import { NoteModel } from './model';
import { NoteService } from './service';

export * from './model';
export * from './service';

const path = t.String({ minLength: 1, maxLength: 4096 });
const name = t.String({ minLength: 1, maxLength: 200 });

function changedTree<T>(roomId: string, result: T) {
  notifyRoomAdmins(roomId, WebsocketEvents.NOTES_UPDATE);
  return result;
}

function saveContent(roomId: string, noteId: string, content: string) {
  const live = NoteStore.replace({ roomId, noteId }, content);
  if (live) {
    socketServerRef.current
      ?.to(noteAudience(roomId, noteId))
      .emit(WebsocketEvents.NOTE_UPDATES, { noteId, ...live });
  }
  return { ...NoteService.tree.getEntryById(roomId, noteId), id: noteId };
}

export const NotesController = new Elysia({ prefix: '/rooms/:id' })
  .use(PlayerAuthMiddleware)
  .get('/notes/', ({ profile }) => NoteService.tree.list(profile.roomId), {
    isPlayerAdmin: true,
  })
  .post(
    '/notes/',
    ({ body, profile }) =>
      changedTree(profile.roomId, NoteService.tree.create(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({
        name,
        parentPath: t.Optional(t.Nullable(path)),
        isFolder: t.Optional(t.Boolean()),
        content: t.Optional(NoteModel.content),
      }),
    },
  )
  .post(
    '/notes/rename',
    ({ body, profile }) =>
      changedTree(profile.roomId, NoteService.tree.rename(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, name }),
    },
  )
  .post(
    '/notes/move',
    ({ body, profile }) => changedTree(profile.roomId, NoteService.tree.move(profile.roomId, body)),
    {
      isPlayerAdmin: true,
      body: t.Object({ path, parentPath: path }),
    },
  )
  .delete(
    '/notes/',
    async ({ body, status, profile }) => {
      await NoteService.tree.delete(profile.roomId, body);
      return changedTree(profile.roomId, status(204));
    },
    {
      isPlayerAdmin: true,
      body: t.Object({ path }),
    },
  )
  .get(
    '/notes/:noteId',
    ({ params, profile }) => {
      const key = { roomId: profile.roomId, noteId: params.noteId };
      const note = NoteService.getById(key);
      // The open copy may have changes not written yet.
      return { ...note, content: NoteStore.peek(key) ?? note.content };
    },
    { isPlayerAdmin: true },
  )
  .put(
    '/notes/:noteId',
    ({ params, body, profile }) => saveContent(profile.roomId, params.noteId, body.content),
    {
      isPlayerAdmin: true,
      body: t.Object({ content: NoteModel.content }),
    },
  );
