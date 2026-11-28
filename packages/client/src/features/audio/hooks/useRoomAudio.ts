import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomStore } from '@client/components/Room/RoomContext';
import { type AudioPlayback, WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { AudioEngine } from '../utils/audioEngine';

const createAudioEngine = (roomId: string) => new AudioEngine(roomId);

export function useAudioEngine(): AudioEngine {
  return useRoomStore(createAudioEngine);
}

export function useAudioEngineState() {
  const engine = useAudioEngine();
  return useSyncExternalStore(engine.subscribe, engine.getState);
}

export function useRoomAudio() {
  const engine = useAudioEngine();
  const { socket, joinCount, sceneId } = useRoomSocket();

  // The scene the socket is in is the active tab's: only its tracks are heard.
  useEffect(() => engine.setScene(sceneId), [engine, sceneId]);

  useEffect(() => {
    let active = true;
    const apply = (playback: AudioPlayback[]) => {
      if (active) engine.apply(playback);
    };
    socket.on(WebsocketEvents.AUDIO_STATE, apply);
    socket.emit(WebsocketEvents.AUDIO_SYNC, apply);
    return () => {
      active = false;
      socket.off(WebsocketEvents.AUDIO_STATE, apply);
    };
  }, [engine, socket, joinCount]);

  useEffect(() => () => engine.dispose(), [engine]);
}
