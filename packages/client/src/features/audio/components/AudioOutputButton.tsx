import {
  Button,
  Caption1,
  makeStyles,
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
  WindowMultipleRegular,
} from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAudioEngine, useAudioEngineState } from '../hooks/useRoomAudio';
import { useAudioOutputStore } from '@client/stores/audioOutput';
import { WheelSlider } from '@client/components/WheelSlider';

const useStyles = makeStyles({
  blocked: { color: tokens.colorPaletteMarigoldForeground1 },
  surface: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    width: '240px',
  },
  title: { fontWeight: tokens.fontWeightSemibold },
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

const MAGNET = 5;
const VOLUME_WHEEL_STEP = 5;

export function AudioOutputButton() {
  const classes = useStyles();
  const { t } = useTranslation();
  const engine = useAudioEngine();
  const { blocked, elsewhere } = useAudioEngineState();
  const volume = useAudioOutputStore((state) => state.volume);
  const muted = useAudioOutputStore((state) => state.muted);
  const setVolume = useAudioOutputStore((state) => state.setVolume);
  const setMuted = useAudioOutputStore((state) => state.setMuted);
  const dragging = useRef(false);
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
            className={blocked ? classes.blocked : undefined}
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
      <PopoverSurface className={classes.surface}>
        <span className={classes.title}>{t('audio.output.title')}</span>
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
      </PopoverSurface>
    </Popover>
  );
}
