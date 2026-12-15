import { WheelSlider } from '@client/components/WheelSlider';
import { useAudioOutputStore } from '@client/stores/audioOutput';
import {
  Button,
  Caption1,
  makeStyles,
  mergeClasses,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  ToggleButton,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  Speaker0Regular,
  Speaker1Regular,
  Speaker2Regular,
  SpeakerMuteRegular,
  SpeakerOffRegular,
  StopRegular,
  WindowMultipleRegular,
} from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type NowPlayingTrack, useNowPlaying } from '../hooks/useNowPlaying';
import { useAudioEngine, useAudioEngineState } from '../hooks/useRoomAudio';
import { usePlayControl } from './PlaybackSection';

const MAGNET = 5;
const VOLUME_WHEEL_STEP = 5;

const useStyles = makeStyles({
  blocked: { color: tokens.colorPaletteMarigoldForeground1 },
  strip: {
    alignSelf: 'stretch',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderTop: `1px solid ${tokens.colorNeutralStroke3}`,
  },
  surface: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    width: '260px',
  },
  title: { fontWeight: tokens.fontWeightSemibold },
  track: { display: 'flex', alignItems: 'center', gap: '2px', minWidth: 0 },
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase200,
  },
  playing: { color: tokens.colorBrandForeground1 },
  status: { color: tokens.colorNeutralForeground3 },
  controls: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  // The rail is centred in the slider, so its middle is 100%; drawn below the thumb so it stays visible.
  slider: {
    flex: 1,
    minWidth: 0,
    '::after': {
      content: '""',
      position: 'absolute',
      left: '50%',
      top: `calc(50% + ${tokens.spacingVerticalM})`,
      width: '1px',
      height: tokens.spacingVerticalXS,
      backgroundColor: tokens.colorNeutralForeground3,
      pointerEvents: 'none',
    },
  },
  percent: { width: '5ch', flexShrink: 0, textAlign: 'end', fontVariantNumeric: 'tabular-nums' },
});

function TrackControls({
  track,
  control,
}: {
  track: NowPlayingTrack;
  control: ReturnType<typeof useNowPlaying>['control'];
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const { playing, label, icon } = usePlayControl(track.status);
  const name = track.name ?? t('audio.untitled');

  return (
    <div className={classes.track}>
      <Tooltip
        content={label}
        relationship="label"
      >
        <Button
          appearance="subtle"
          size="small"
          icon={icon}
          onClick={() => control([playing ? 'pause' : 'play', track.trackId], track.sceneId)}
        />
      </Tooltip>
      <span
        className={mergeClasses(classes.name, playing && classes.playing)}
        title={name}
      >
        {name}
      </span>
      <Tooltip
        content={t('audio.stop')}
        relationship="label"
      >
        <Button
          appearance="subtle"
          size="small"
          icon={<StopRegular />}
          onClick={() => control(['stop', track.trackId], track.sceneId)}
        />
      </Tooltip>
    </div>
  );
}

function NowPlaying({ nowPlaying, canControl, control }: ReturnType<typeof useNowPlaying>) {
  const classes = useStyles();
  const { t } = useTranslation();
  if (!nowPlaying.length) {
    return <Caption1 className={classes.status}>{t('audio.playback.empty')}</Caption1>;
  }
  if (!canControl) {
    return (
      <Caption1 className={classes.status}>
        {t('audio.player.playing', { count: nowPlaying.length })}
      </Caption1>
    );
  }
  return nowPlaying.map((track) => (
    <TrackControls
      key={track.key}
      track={track}
      control={control}
    />
  ));
}

function OutputControls() {
  const classes = useStyles();
  const { t } = useTranslation();
  const engine = useAudioEngine();
  const { blocked, elsewhere } = useAudioEngineState();
  const volume = useAudioOutputStore((state) => state.volume);
  const muted = useAudioOutputStore((state) => state.muted);
  const setVolume = useAudioOutputStore((state) => state.setVolume);
  const setMuted = useAudioOutputStore((state) => state.setMuted);
  const dragging = useRef(false);

  return (
    <>
      <div className={classes.controls}>
        <Tooltip
          content={muted ? t('audio.output.unmute') : t('audio.output.mute')}
          relationship="label"
        >
          <ToggleButton
            appearance="subtle"
            size="small"
            checked={muted}
            icon={muted ? <SpeakerMuteRegular /> : <Speaker2Regular />}
            onClick={() => setMuted(!muted)}
          />
        </Tooltip>
        <WheelSlider
          className={classes.slider}
          aria-label={t('audio.output.volume')}
          min={0}
          max={200}
          wheelStep={VOLUME_WHEEL_STEP}
          value={Math.round(volume * 100)}
          // Only a drag snaps, so the arrow keys and the wheel still step past 100%.
          onPointerDown={() => (dragging.current = true)}
          onPointerUp={() => (dragging.current = false)}
          onKeyDown={() => (dragging.current = false)}
          onChange={(next) => {
            const snap = dragging.current && Math.abs(next - 100) <= MAGNET;
            setVolume((snap ? 100 : next) / 100);
          }}
        />
        <Caption1
          className={classes.percent}
          aria-hidden
        >
          {Math.round(volume * 100)}%
        </Caption1>
      </div>
      {blocked && <Caption1>{t('audio.output.blockedHint')}</Caption1>}
      {elsewhere && (
        <>
          <Caption1>{t('audio.output.elsewhere')}</Caption1>
          <Button
            size="small"
            onClick={engine.playHere}
          >
            {t('audio.output.playHere')}
          </Button>
        </>
      )}
    </>
  );
}

/** Docked under the drawer's panel while something plays, so playback stays at hand whatever the panel. */
export function AudioPlayerStrip() {
  const classes = useStyles();
  const { t } = useTranslation();
  const player = useNowPlaying();
  if (!player.nowPlaying.length) return null;

  return (
    <section
      className={classes.strip}
      aria-label={t('audio.output.title')}
    >
      <NowPlaying {...player} />
      <OutputControls />
    </section>
  );
}

export function AudioPlayerButton({ className }: { className?: string }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const player = useNowPlaying();
  const { blocked, elsewhere } = useAudioEngineState();
  const volume = useAudioOutputStore((state) => state.volume);
  const muted = useAudioOutputStore((state) => state.muted);
  const silent = muted || volume === 0;
  const VolumeIcon =
    volume < 1 / 3 ? Speaker0Regular : volume < 2 / 3 ? Speaker1Regular : Speaker2Regular;

  return (
    <Popover
      withArrow
      positioning="after"
    >
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip
          withArrow
          content={
            blocked
              ? t('audio.output.blocked')
              : elsewhere
                ? t('audio.output.elsewhere')
                : t('audio.output.title')
          }
          relationship="label"
          positioning="after"
        >
          <Button
            className={mergeClasses(className, blocked && classes.blocked)}
            icon={
              blocked ? (
                <SpeakerOffRegular />
              ) : elsewhere ? (
                <WindowMultipleRegular />
              ) : silent ? (
                <SpeakerMuteRegular />
              ) : (
                <VolumeIcon />
              )
            }
            appearance="subtle"
            shape="square"
            size="large"
          />
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface
        className={classes.surface}
        aria-label={t('audio.output.title')}
      >
        <span className={classes.title}>{t('audio.output.title')}</span>
        <NowPlaying {...player} />
        <OutputControls />
      </PopoverSurface>
    </Popover>
  );
}
