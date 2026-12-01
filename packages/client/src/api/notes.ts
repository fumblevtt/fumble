import { mutationKeys } from '@client/api/mutationKeys';
import type { NoteDTO, NoteTreeDTO } from '@fumblevtt/server';
import { responseData } from '@client/api/response';
import { queryClient } from '@client/lib/queryClient';
import { useMutation, useQuery } from '@tanstack/react-query';
import { TAB_ID } from '@client/utils/tabId';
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

type Relocation = {
  playerId: string;
  path: string;
  parentPath: string | null;
  targetPlayerId: string;
};

export function useNoteMutations(roomId: string) {
  const refreshNotes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).notes });
  const asNote =
    (playerId: string) =>
    (note: NoteDTO): Note => ({ ...note, playerId });
  const relocation = ({ playerId, path, parentPath, targetPlayerId }: Relocation) => ({
    path,
    parentPath: parentPath ?? '/',
    playerId,
    targetPlayerId,
  });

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
    onSettled: refreshNotes,
  });

  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.move,
    mutationFn: async (body: Relocation) =>
      asNote(body.targetPlayerId)(responseData(await notesApi(roomId).move.post(relocation(body)))),
    onSettled: refreshNotes,
  });

  const copy = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.copy,
    mutationFn: async (body: Relocation) =>
      asNote(body.targetPlayerId)(responseData(await notesApi(roomId).copy.post(relocation(body)))),
    onSettled: refreshNotes,
  });

  const remove = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.remove,
    mutationFn: async ({ playerId, path }: { playerId: string; path: string }) => {
      const { trashId, orphanedAttachments } = responseData(
        await notesApi(roomId).delete({ path, playerId, tabId: TAB_ID }),
      );
      if (!trashId) throw new Error('Not moved to the trash');
      return { trashId, orphans: orphanedAttachments.map(asNote(playerId)) };
    },
    onSettled: refreshNotes,
  });

  const restore = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.restore,
    mutationFn: async ({ playerId, trashId }: { playerId: string; trashId: string }) =>
      asNote(playerId)(responseData(await notesApi(roomId).restore.post({ trashId, playerId }))),
    onSettled: refreshNotes,
  });

  const upload = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.upload,
    mutationFn: async ({
      playerId,
      name,
      file,
      parentPath,
    }: {
      playerId: string;
      name: string;
      file: File;
      parentPath?: string;
    }) =>
      asNote(playerId)(
        responseData(
          await notesApi(roomId).files.post({
            file,
            name,
            playerId,
            ...(parentPath && { parentPath }),
          }),
        ),
      ),
    onSettled: refreshNotes,
  });

  return { create, rename, move, copy, remove, restore, upload };
}
