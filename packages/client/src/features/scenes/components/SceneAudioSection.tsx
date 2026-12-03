import {
  useAudioLibrary,
  useAudioMutations,
  useSceneAudio,
  useSceneAudioMutation,
} from '@client/api/audio';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useSceneAudioOpen } from '@client/features/scenes/stores/sceneTree';
import { WebsocketEvents } from '@fumblevtt/shared';
import { makeStyles } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { PlaybackItem } from '@client/features/audio/components/PlaybackSection';
import { useAudioEngineState } from '@client/features/audio/hooks/useRoomAudio';

const useStyles = makeStyles({
  list: { listStyle: 'none', margin: 0, padding: 0 },
});

export function SceneAudioSection({ sceneId }: { sceneId: string }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { socket } = useRoomSocket();
  const open = useSceneAudioOpen((state) => state.open);
  const setOpen = useSceneAudioOpen((state) => state.setOpen);
  const { data: entries = [] } = useAudioLibrary(roomId);
  const { data: trackIds = [] } = useSceneAudio(roomId, sceneId);
  const setScene = useSceneAudioMutation(roomId);
  const { update } = useAudioMutations(roomId);
  const { tracks } = useAudioEngineState();
  const entriesById = new Map(entries.flatMap((entry) => (entry.id ? [[entry.id, entry]] : [])));
  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message });
  const remove = (trackId: string) =>
    setScene.mutate(
      { sceneId, trackIds: trackIds.filter((id) => id !== trackId) },
      { onError: showError },
    );
  const title = t('audio.scene.title');

  return (
    <ExplorerSection
      title={title}
      count={trackIds.length}
      open={open}
      onOpenChange={setOpen}
    >
      {trackIds.length ? (
        <ul
          className={classes.list}
          aria-label={title}
        >
          {trackIds.map((trackId) => (
            <PlaybackItem
              key={trackId}
              trackId={trackId}
              entry={entriesById.get(trackId)}
              status={
                tracks[trackId] ?? {
                  paused: true,
                  ended: false,
                  failed: false,
                  sceneIds: [sceneId],
                }
              }
              onControl={(action) => socket.emit(WebsocketEvents.AUDIO_CONTROL, action)}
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
