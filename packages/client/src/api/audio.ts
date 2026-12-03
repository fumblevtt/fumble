import { mutationKeys } from '@client/api/mutationKeys';
import { apiError, responseData } from '@client/api/response';
import i18n from '@client/lib/i18n';
import { analyzeAudio } from '@client/utils/audioAnalysis';
import {
  type AudioLibraryEntry,
  type AudioSettings,
  type AudioTrack,
  MAX_AUDIO_FILE_SIZE,
} from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { TAB_ID } from '@client/utils/tabId';
import { useMutation, useQuery } from '@tanstack/react-query';
import { playerClient, refreshPlayerSession } from './clients/player';
import { queryKeys } from './queryKeys';

const audioApi = (roomId: string) => playerClient.rooms({ id: roomId }).audio;

export const audioFileUrl = (roomId: string, trackId: string) =>
  `/api/rooms/${encodeURIComponent(roomId)}/audio/${encodeURIComponent(trackId)}/file`;

export async function fetchAudioResponse(roomId: string, trackId: string) {
  const url = audioFileUrl(roomId, trackId);
  let response = await fetch(url, { credentials: 'include' });
  if (response.status === 401 && (await refreshPlayerSession(roomId).catch(() => false))) {
    response = await fetch(url, { credentials: 'include' });
  }
  return response;
}

function postWithProgress(url: string, body: FormData, onProgress: (fraction: number) => void) {
  return new Promise<{ status: number; value: unknown }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.withCredentials = true;
    request.responseType = 'json';
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => resolve({ status: request.status, value: request.response });
    request.onerror = () => reject(new Error(i18n.t('api.requestFailed', { status: 0 })));
    request.send(body);
  });
}

async function uploadTrack(
  roomId: string,
  { file, name, parentPath }: { file: File; name: string; parentPath: string | null },
  onProgress: (fraction: number) => void,
) {
  const url = `/api/rooms/${encodeURIComponent(roomId)}/audio`;
  const body = new FormData();
  body.append('file', file);
  body.append('name', name);
  if (parentPath) body.append('parentPath', parentPath);
  let response = await postWithProgress(url, body, onProgress);
  if (response.status === 401 && (await refreshPlayerSession(roomId).catch(() => false))) {
    response = await postWithProgress(url, body, onProgress);
  }
  if (response.status >= 400 || !response.value) throw apiError(response);
  return response.value as AudioLibraryEntry;
}

export function useAudioLibrary(roomId: string, { enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: queryKeys.room(roomId).audio,
    queryFn: async () => responseData(await audioApi(roomId).get()),
  });
}

export function useSceneAudio(roomId: string, sceneId: string | null) {
  return useQuery({
    queryKey: queryKeys.room(roomId).sceneAudio(sceneId ?? ''),
    queryFn: async () =>
      responseData(
        await audioApi(roomId)
          .scenes({ sceneId: sceneId ?? '' })
          .get(),
      ),
    enabled: sceneId !== null,
  });
}

export function useSceneAudioMutation(roomId: string) {
  return useMutation({
    mutationKey: mutationKeys.room(roomId).audio.scene,
    mutationFn: async ({ sceneId, trackIds }: { sceneId: string; trackIds: string[] }) =>
      responseData(await audioApi(roomId).scenes({ sceneId }).put({ trackIds })),
    onSuccess: (tracks, { sceneId }) =>
      queryClient.setQueryData(queryKeys.room(roomId).sceneAudio(sceneId), tracks),
  });
}

export function useSceneTrackMutation(roomId: string, sceneId: string) {
  return useMutation({
    mutationKey: mutationKeys.room(roomId).audio.sceneTrack,
    mutationFn: async ({ id, ...body }: { id: string } & Partial<AudioSettings>) =>
      responseData(await audioApi(roomId).scenes({ sceneId })({ trackId: id }).patch(body)),
    onSuccess: (tracks) =>
      queryClient.setQueryData(queryKeys.room(roomId).sceneAudio(sceneId), tracks),
  });
}

export function useAudioMutations(roomId: string) {
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).audio });
  const upload = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.upload,
    mutationFn: async ({
      file,
      name,
      parentPath,
      onProgress = () => {},
    }: {
      file: File;
      name: string;
      parentPath: string | null;
      onProgress?: (fraction: number) => void;
    }) => {
      if (file.size > MAX_AUDIO_FILE_SIZE) {
        throw new Error(
          i18n.t('audio.errors.tooLarge', {
            name: file.name,
            size: MAX_AUDIO_FILE_SIZE / 1024 / 1024,
          }),
        );
      }
      const entry = await uploadTrack(roomId, { file, name, parentPath }, onProgress);
      const analysis = entry.id ? await analyzeAudio(await file.arrayBuffer()) : null;
      if (!entry.id || !analysis) return entry;
      return responseData(await audioApi(roomId)({ trackId: entry.id }).patch(analysis));
    },
    onSettled: refresh,
  });
  const createFolder = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.create,
    mutationFn: async (body: { name: string; parentPath: string | null }) =>
      responseData(await audioApi(roomId).folders.post(body)),
    onSettled: refresh,
  });
  const update = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.update,
    mutationFn: async ({
      id,
      ...body
    }: { id: string } & Partial<Pick<AudioTrack, 'volume' | 'loop'>>) =>
      responseData(await audioApi(roomId)({ trackId: id }).patch(body)),
    onSettled: refresh,
  });
  const rename = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.rename,
    mutationFn: async (body: { path: string; name: string }) =>
      responseData(await audioApi(roomId).rename.post(body)),
    onSettled: refresh,
  });
  const move = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.move,
    mutationFn: async (body: { path: string; parentPath: string | null }) =>
      responseData(
        await audioApi(roomId).move.post({ ...body, parentPath: body.parentPath ?? '/' }),
      ),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.remove,
    mutationFn: async (path: string) => {
      const { trashId } = responseData(await audioApi(roomId).delete({ path, tabId: TAB_ID }));
      if (!trashId) throw new Error('Not moved to the trash');
      return trashId;
    },
    onSettled: refresh,
  });
  const restore = useMutation({
    mutationKey: mutationKeys.room(roomId).audio.restore,
    mutationFn: async (trashId: string) =>
      responseData(await audioApi(roomId).restore.post({ trashId })),
    onSettled: refresh,
  });
  return { upload, createFolder, update, rename, move, remove, restore };
}

export function useTrackWaveform(roomId: string, trackId: string, track: AudioTrack | null) {
  return useQuery({
    queryKey: queryKeys.room(roomId).waveform(trackId),
    enabled: !!track && !track.peaks,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await fetchAudioResponse(roomId, trackId);
      if (!response.ok) throw new Error(i18n.t('api.requestFailed', { status: response.status }));
      const analysis = await analyzeAudio(await response.arrayBuffer());
      if (!analysis) return null;
      responseData(await audioApi(roomId)({ trackId }).patch(analysis));
      await queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).audio });
      return analysis;
    },
  });
}
