import { useTrackWaveform } from '@client/api/audio';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { ExplorerSection } from '@client/components/Explorer/Explorer';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { WheelSlider } from '@client/components/WheelSlider';
import { type AudioAction, audioKey, type AudioLibraryEntry, debounce } from '@fumblevtt/shared';
import {
  Button,
  makeStyles,
  MenuDivider,
  MenuItem,
  mergeClasses,
  ToggleButton,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  ArrowRepeatAllOffRegular,
  ArrowRepeatAllRegular,
  DismissRegular,
  PauseRegular,
  PlayRegular,
  Speaker2Regular,
  SpeakerMuteRegular,
  StopRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlaybackState, usePlaybackStore } from '../stores/audio';
import type { AudioTrackStatus } from '../utils/audioEngine';
import { isPlaying } from '../utils/playback';
import { Waveform } from './Waveform';

const VOLUME_COMMIT_DELAY = 150;
const VOLUME_WHEEL_STEP = 5;

const useStyles = makeStyles({
  list: { listStyle: 'none', margin: 0, padding: 0 },
  item: {
    display: 'flex',
    gap: '2px',
    flexDirection: 'column',
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: '12px',
    paddingRight: tokens.spacingHorizontalS,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    ':last-child': { borderBottom: 'none' },
  },
  line: { display: 'flex', alignItems: 'center', gap: '2px', minWidth: 0 },
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '13px',
  },
  playing: { color: tokens.colorBrandForeground1 },
  volumeIcon: {
    display: 'flex',
    flexShrink: 0,
    minWidth: '24px',
    width: '24px',
    height: '24px',
    justifyContent: 'center',
    fontSize: '16px',
    color: tokens.colorNeutralForeground3,
  },
  slider: { flex: 1, minWidth: 0 },
});

function TrackVolume({
  volume,
  label,
  onCommit,
}: {
  volume: number;
  label: string;
  onCommit: (volume: number) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const [draft, setDraft] = useState<number | null>(null);
  const [commit] = useState(() => debounce(onCommit, VOLUME_COMMIT_DELAY));
  const lastAudibleVolume = useRef(volume || 1);
  const value = Math.round(volume * 100);
  const currentValue = draft ?? value;
  if (draft === value) setDraft(null);
  const muted = currentValue === 0;

  return (
    <div className={classes.line}>
      <Tooltip
        content={t(muted ? 'audio.output.unmute' : 'audio.output.mute')}
        relationship="label"
      >
        <ToggleButton
          className={classes.volumeIcon}
          appearance="subtle"
          size="small"
          checked={muted}
          icon={muted ? <SpeakerMuteRegular /> : <Speaker2Regular />}
          onClick={() => {
            if (!muted) lastAudibleVolume.current = currentValue / 100;
            const next = muted ? Math.round(lastAudibleVolume.current * 100) : 0;
            setDraft(next);
            commit(next / 100);
          }}
        />
      </Tooltip>
      <WheelSlider
        className={classes.slider}
        size="small"
        aria-label={label}
        min={0}
        max={100}
        wheelStep={VOLUME_WHEEL_STEP}
        value={currentValue}
        onChange={(next) => {
          setDraft(next);
          if (next > 0) lastAudibleVolume.current = next / 100;
          commit(next / 100);
        }}
      />
    </div>
  );
}

export function usePlayControl(status: AudioTrackStatus) {
  const { t } = useTranslation();
  const playing = isPlaying(status);
  const label = status.failed
    ? t('audio.errors.playback')
    : t(playing ? 'audio.pause' : 'audio.play');
  const icon = status.failed ? (
    <ArrowClockwiseRegular />
  ) : playing ? (
    <PauseRegular />
  ) : (
    <PlayRegular />
  );
  return { playing, label, icon };
}

export function PlaybackItem({
  trackId,
  entry,
  status,
  onControl,
  onUpdate,
  onRemove,
  onReveal,
}: {
  trackId: string;
  entry: AudioLibraryEntry | undefined;
  status: AudioTrackStatus;
  onControl: (action: AudioAction) => void;
  onUpdate: (change: { id: string; volume?: number; loop?: boolean }) => void;
  onRemove?: () => void;
  onReveal?: (entry: AudioLibraryEntry) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const name = entry?.name ?? t('audio.untitled');
  const track = entry?.track ?? null;
  const waveform = useTrackWaveform(roomId, trackId, track);
  const { playing, label: playControlLabel, icon: playControlIcon } = usePlayControl(status);

  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);

  return (
    <li
      className={classes.item}
      onContextMenu={(event) => {
        event.preventDefault();
        const { left, top } = event.currentTarget.getBoundingClientRect();
        const fromKeyboard = event.clientX === 0 && event.clientY === 0;
        setContextMenu(fromKeyboard ? { x: left, y: top } : { x: event.clientX, y: event.clientY });
      }}
    >
      <div className={classes.line}>
        <Tooltip
          content={playControlLabel}
          relationship="label"
        >
          <Button
            appearance="subtle"
            size="small"
            icon={playControlIcon}
            onClick={() => onControl([playing ? 'pause' : 'play', trackId])}
          />
        </Tooltip>
        <span
          className={mergeClasses(classes.name, playing && classes.playing)}
          title={name}
        >
          {name}
        </span>
        {track && (
          <Tooltip
            content={status.loop ? t('audio.loopOn') : t('audio.loopOff')}
            relationship="label"
          >
            <ToggleButton
              appearance="subtle"
              size="small"
              checked={status.loop}
              icon={status.loop ? <ArrowRepeatAllRegular /> : <ArrowRepeatAllOffRegular />}
              onClick={() => onUpdate({ id: trackId, loop: !status.loop })}
            />
          </Tooltip>
        )}
        <Tooltip
          content={t('audio.stop')}
          relationship="label"
        >
          <Button
            appearance="subtle"
            size="small"
            icon={<StopRegular />}
            onClick={() => onControl(['stop', trackId])}
          />
        </Tooltip>
        {onRemove && (
          <Tooltip
            content={t('audio.scene.remove')}
            relationship="label"
          >
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              onClick={onRemove}
            />
          </Tooltip>
        )}
      </div>
      <Waveform
        playbackKey={audioKey({ trackId, sceneId: status.sceneId })}
        label={t('audio.seek', { name })}
        peaks={track?.peaks ?? waveform.data?.peaks ?? null}
        duration={track?.duration ?? waveform.data?.duration ?? null}
        onSeek={(position) => onControl(['seek', trackId, position])}
      />
      {track && (
        <TrackVolume
          volume={track.volume}
          label={t('audio.volume', { name })}
          onCommit={(volume) => onUpdate({ id: trackId, volume })}
        />
      )}
      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        <MenuItem
          icon={playControlIcon}
          onClick={() => onControl([playing ? 'pause' : 'play', trackId])}
        >
          {playControlLabel}
        </MenuItem>
        {track && (
          <MenuItem
            icon={status.loop ? <ArrowRepeatAllOffRegular /> : <ArrowRepeatAllRegular />}
            onClick={() => onUpdate({ id: trackId, loop: !status.loop })}
          >
            {status.loop ? t('audio.loopOff') : t('audio.loopOn')}
          </MenuItem>
        )}
        <MenuItem
          icon={<StopRegular />}
          onClick={() => onControl(['stop', trackId])}
        >
          {t('audio.stop')}
        </MenuItem>
        {onRemove && (
          <MenuItem
            icon={<DismissRegular />}
            onClick={onRemove}
          >
            {t('audio.scene.remove')}
          </MenuItem>
        )}
        <MenuDivider />
        <CopyLinkMenuItem
          kind="audio"
          id={trackId}
        />
        {entry && onReveal && (
          <MenuItem
            icon={<TextBulletListTreeRegular />}
            onClick={() => onReveal(entry)}
          >
            {t('explorer.reveal')}
          </MenuItem>
        )}
      </ContextMenu>
    </li>
  );
}

export function PlaybackSection({
  entriesById,
  statuses,
  onControl,
  onUpdate,
  onReveal,
}: {
  entriesById: ReadonlyMap<string, AudioLibraryEntry>;
  statuses: Readonly<Record<string, AudioTrackStatus>>;
  onControl: (action: AudioAction) => void;
  onUpdate: (change: { id: string; volume?: number; loop?: boolean }) => void;
  onReveal: (entry: AudioLibraryEntry) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const playback = usePlaybackStore();
  const open = usePlaybackState((state) => state.open);
  const active = Object.entries(statuses).filter(([, status]) => !status.ended && !status.sceneId);
  if (!active.length) return null;
  const names = active
    .map(([trackId]) => entriesById.get(trackId)?.name ?? t('audio.untitled'))
    .join(', ');

  return (
    <ExplorerSection
      title={t('audio.playback.title')}
      count={active.length}
      summary={names}
      open={open}
      onOpenChange={playback.getState().setOpen}
      placement="top"
      actions={
        active.length > 0 && (
          <IconAction
            label={t('audio.stopAll')}
            icon={<StopRegular />}
            onClick={() => onControl(['stopAll'])}
          />
        )
      }
    >
      <ul
        className={classes.list}
        aria-label={t('audio.playback.title')}
      >
        {active.map(([trackId, status]) => (
          <PlaybackItem
            key={trackId}
            trackId={trackId}
            entry={entriesById.get(trackId)}
            status={status}
            onControl={onControl}
            onUpdate={onUpdate}
            onReveal={onReveal}
          />
        ))}
      </ul>
    </ExplorerSection>
  );
}
