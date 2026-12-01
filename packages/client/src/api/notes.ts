import { mutationKeys } from '@client/api/mutationKeys';
import type { NoteDTO, NoteTreeDTO } from '@fumblevtt/server';
import { responseData } from '@client/api/response';
import { queryClient } from '@client/lib/queryClient';
import { useMutation, useQuery } from '@tanstack/react-query';
import { playerClient } from './clients/player';
import { queryKeys } from './queryKeys';

/** Content is read and written by id, which survives renames and moves. Folders have no id. */
export type Note = NoteDTO & { playerId: string };
export type NoteTree = NoteTreeDTO;

const notesApi = (roomId: string) => playerClient.rooms({ id: roomId }).notes;

const flatten = (trees: NoteTree[]): Note[] =>
  trees.flatMap((tree) => tree.entries.map((entry) => ({ ...entry, playerId: tree.playerId })));

const notesQuery = (roomId: string) => ({
  queryKey: queryKeys.room(roomId).notes,
  queryFn: async (): Promise<NoteTree[]> => responseData(await notesApi(roomId).get()),
});

export const noteFileUrl = (roomId: string, noteId: string) =>
  `/api/rooms/${encodeURIComponent(roomId)}/notes/${encodeURIComponent(noteId)}/file`;

export const cachedNotes = (roomId: string): Note[] =>
  flatten(queryClient.getQueryData<NoteTree[]>(queryKeys.room(roomId).notes) ?? []);

export function useNoteTrees(roomId: string, { enabled = true } = {}) {
  return useQuery({ ...notesQuery(roomId), enabled });
}

/** Every note the user may see, each with its owner; paths repeat across owners, ids do not. */
export function useNotes(roomId: string, { enabled = true } = {}) {
  return useQuery({ ...notesQuery(roomId), enabled, select: flatten });
}

export function useNoteBacklinks(roomId: string, noteId: string, { enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: queryKeys.room(roomId).noteBacklinks(noteId),
    queryFn: async () => responseData(await notesApi(roomId)({ noteId }).backlinks.get()),
  });
}

export interface NoteMutationOptions {
  onRelocated?: (playerId: string, from: string, to: string) => void;
}

export function useNoteMutations(roomId: string, options: NoteMutationOptions = {}) {
  const refreshNotes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).notes });
  const asNote =
    (playerId: string) =>
    (note: NoteDTO): Note => ({ ...note, playerId });

  const create = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.create,
    mutationFn: async ({
      playerId,
      ...body
    }: {
      name: string;
      parentPath: string | null;
      isFolder: boolean;
      content?: string;
      playerId: string;
    }) => asNote(playerId)(responseData(await notesApi(roomId).post({ ...body, playerId }))),
    onSettled: refreshNotes,
  });

  const rename = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.rename,
    mutationFn: async ({
      playerId,
      path,
      name,
    }: {
      playerId: string;
      path: string;
      name: string;
    }) =>
      asNote(playerId)(responseData(await notesApi(roomId).rename.post({ path, name, playerId }))),
    onSuccess: (note, { path }) => options.onRelocated?.(note.playerId, path, note.path),
    onSettled: refreshNotes,
  });

  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.move,
    mutationFn: async ({
      playerId,
      path,
      parentPath,
    }: {
      playerId: string;
      path: string;
      parentPath: string | null;
    }) =>
      asNote(playerId)(
        responseData(
          await notesApi(roomId).move.post({ path, parentPath: parentPath ?? '/', playerId }),
        ),
      ),
    onSuccess: (note, { path }) => options.onRelocated?.(note.playerId, path, note.path),
    onSettled: refreshNotes,
  });

  const remove = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.remove,
    mutationFn: async ({ playerId, path }: { playerId: string; path: string }) =>
      responseData(await notesApi(roomId).delete({ path, playerId })).orphanedAttachments.map(
        asNote(playerId),
      ),
    onSettled: refreshNotes,
  });

  const upload = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.upload,
    mutationFn: async ({ playerId, name, file }: { playerId: string; name: string; file: File }) =>
      asNote(playerId)(
        responseData(
          await notesApi(roomId).attachments.post({
            file,
            name,
            playerId,
          }),
        ),
      ),
    onSettled: refreshNotes,
  });

  return { create, rename, move, remove, upload };
}
