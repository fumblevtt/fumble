import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ROW_ACTIONS_DISPLAY } from '@client/components/Explorer/core/FileExplorerTree';
import { Button, makeStyles, mergeClasses, Tooltip } from '@fluentui/react-components';
import { PauseRegular, PlayRegular } from '@fluentui/react-icons';
import { type AudioLibraryEntry, WebsocketEvents } from '@fumblevtt/shared';
import { useTranslation } from 'react-i18next';
import { useAudioEngineState } from '../hooks/useRoomAudio';
import { isPlaying } from '../utils/playback';

const useStyles = makeStyles({
  action: {
    display: `var(${ROW_ACTIONS_DISPLAY})`,
    flexShrink: 0,
    minWidth: 'auto',
    width: '20px',
    height: '20px',
    padding: 0,
  },
  playing: { display: 'flex' },
});

export function TrackPlayButton({ item }: { item: AudioLibraryEntry }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const { socket } = useRoomSocket();
  const { tracks } = useAudioEngineState();
  const playing = isPlaying(item.id ? tracks[item.id] : undefined);
  if (!item.id || !item.track) return null;
  const { id } = item;

  return (
    <Tooltip
      content={playing ? t('audio.pause') : t('audio.play')}
      relationship="label"
    >
      <Button
        className={mergeClasses(classes.action, playing && classes.playing)}
        appearance="subtle"
        size="small"
        icon={playing ? <PauseRegular /> : <PlayRegular />}
        onClick={(event) => {
          event.stopPropagation();
          socket.emit(WebsocketEvents.AUDIO_CONTROL, [playing ? 'pause' : 'play', id]);
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      />
    </Tooltip>
  );
}
