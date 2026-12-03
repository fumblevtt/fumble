import {
  useAudioLibrary,
  useSceneAudio,
  useSceneAudioMutation,
  useSceneTrackMutation,
} from '@client/api/audio';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useSceneAudioOpen } from '@client/features/scenes/stores/sceneTree';
import {
  audioKey,
  type AudioLibraryEntry,
  type AudioSettings,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { makeStyles } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { PlaybackItem } from '@client/features/audio/components/PlaybackSection';
import { useAudioEngineState } from '@client/features/audio/hooks/useRoomAudio';

const useStyles = makeStyles({
  list: { listStyle: 'none', margin: 0, padding: 0 },
});

const withSettings = (
  entry: AudioLibraryEntry | undefined,
  { volume, loop }: AudioSettings,
): AudioLibraryEntry | undefined =>
  entry?.track ? { ...entry, track: { ...entry.track, volume, loop } } : entry;

export function SceneAudioSection({ sceneId }: { sceneId: string }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { socket } = useRoomSocket();
  const open = useSceneAudioOpen((state) => state.open);
  const setOpen = useSceneAudioOpen((state) => state.setOpen);
  const { data: entries = [] } = useAudioLibrary(roomId);
  const { data: sceneTracks = [] } = useSceneAudio(roomId, sceneId);
  const setScene = useSceneAudioMutation(roomId);
  const update = useSceneTrackMutation(roomId, sceneId);
  const { tracks } = useAudioEngineState();
  const entriesById = new Map(entries.flatMap((entry) => (entry.id ? [[entry.id, entry]] : [])));
  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message });
  const remove = (trackId: string) =>
    setScene.mutate(
      {
        sceneId,
        trackIds: sceneTracks.flatMap((track) =>
          track.trackId === trackId ? [] : [track.trackId],
        ),
      },
      { onError: showError },
    );
  const title = t('audio.scene.title');

  return (
    <ExplorerSection
      title={title}
      count={sceneTracks.length}
      open={open}
      onOpenChange={setOpen}
    >
      {sceneTracks.length ? (
        <ul
          className={classes.list}
          aria-label={title}
        >
          {sceneTracks.map(({ trackId, volume, loop }) => (
            <PlaybackItem
              key={trackId}
              trackId={trackId}
              entry={withSettings(entriesById.get(trackId), { volume, loop })}
              status={
                tracks[audioKey({ trackId, sceneId })] ?? {
                  paused: true,
                  ended: false,
                  failed: false,
                  loop,
                  sceneId,
                }
              }
              onControl={(action) => socket.emit(WebsocketEvents.AUDIO_CONTROL, action, sceneId)}
              onUpdate={(change) => update.mutate(change, { onError: showError })}
              onRemove={() => remove(trackId)}
            />
          ))}
        </ul>
      ) : (
        <ExplorerMessage>{t('audio.scene.empty')}</ExplorerMessage>
      )}
    </ExplorerSection>
  );
}
