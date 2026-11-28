import { mutationKeys } from '@client/api/mutationKeys';
import type { NoteDTO } from '@fumblevtt/server';
import { apiError, responseData } from '@client/api/response';
import { queryClient } from '@client/lib/queryClient';
import { useMutation, useQuery } from '@tanstack/react-query';
import { playerClient } from './clients/player';
import { queryKeys } from './queryKeys';

/** Content is read and written by id, which survives renames and moves. Folders have no id. */
export type Note = NoteDTO;

const notesApi = (roomId: string) => playerClient.rooms({ id: roomId }).notes;

export function useNotes(roomId: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: queryKeys.room(roomId).notes,
    queryFn: async () => responseData(await notesApi(roomId).get()),
    enabled,
  });
}

export interface NoteMutationOptions {
  onRelocated?: (from: string, to: string) => void;
}

export function useNoteMutations(roomId: string, options: NoteMutationOptions = {}) {
  const refreshNotes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).notes });

  const create = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.create,
    mutationFn: async (body: {
      name: string;
      parentPath: string | null;
      isFolder: boolean;
      content?: string;
    }) => responseData(await notesApi(roomId).post(body)),
    onSettled: refreshNotes,
  });

  const rename = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.rename,
    mutationFn: async ({ path, name }: { path: string; name: string }) =>
      responseData(await notesApi(roomId).rename.post({ path, name })),
    onSuccess: (note, { path }) => options.onRelocated?.(path, note.path),
    onSettled: refreshNotes,
  });

  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.move,
    mutationFn: async ({ path, parentPath }: { path: string; parentPath: string | null }) =>
      responseData(await notesApi(roomId).move.post({ path, parentPath: parentPath ?? '/' })),
    onSuccess: (note, { path }) => options.onRelocated?.(path, note.path),
    onSettled: refreshNotes,
  });

  const remove = useMutation({
    mutationKey: mutationKeys.room(roomId).notes.remove,
    mutationFn: async ({ path }: { path: string }) => {
      const { error } = await notesApi(roomId).delete({ path });
      if (error) throw apiError(error);
    },
    onSettled: refreshNotes,
  });

  return { create, rename, move, remove };
}
