import { useAudioLibrary } from '@client/api/audio';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { type AudioAction, isRoomAdmin, WebsocketEvents } from '@fumblevtt/shared';
import type { AudioTrackStatus } from '../utils/audioEngine';
import { isPlaying } from '../utils/playback';
import { useAudioEngineState } from './useRoomAudio';

export type NowPlayingTrack = {
  key: string;
  trackId: string;
  sceneId: string | null;
  /** Null where the library, and with it the track's name, is out of reach. */
  name: string | null;
  status: AudioTrackStatus;
};

// Inverts audioKey: a scene's copy is keyed `${sceneId}/${trackId}`.
const trackIdOf = (key: string, { sceneId }: AudioTrackStatus) =>
  sceneId ? key.slice(sceneId.length + 1) : key;

/** The tracks heard here: the room's and the current scene's; paused ones only for who can resume them. */
export function useNowPlaying() {
  const roomId = useRoomId();
  const { socket, sceneId } = useRoomSocket();
  const { data: me } = usePlayerProfile(roomId);
  const canControl = isRoomAdmin(me?.permission);
  const { data: entries } = useAudioLibrary(roomId, { enabled: canControl });
  const { tracks } = useAudioEngineState();
  const names = new Map(entries?.flatMap((entry) => (entry.id ? [[entry.id, entry.name]] : [])));

  const nowPlaying: NowPlayingTrack[] = Object.entries(tracks).flatMap(([key, status]) => {
    const heard = !status.sceneId || status.sceneId === sceneId;
    const shown = canControl ? !status.ended : isPlaying(status);
    if (!heard || !shown) return [];
    const trackId = trackIdOf(key, status);
    return [{ key, trackId, sceneId: status.sceneId, name: names.get(trackId) ?? null, status }];
  });

  const control = (action: AudioAction, target: string | null) =>
    socket.emit(WebsocketEvents.AUDIO_CONTROL, action, target ?? undefined);

  return { nowPlaying, canControl, control };
}
