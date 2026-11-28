import {
  Button,
  Caption1,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Slider,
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
import { useTranslation } from 'react-i18next';
import { useAudioEngine, useAudioEngineState } from '../hooks/useRoomAudio';
import { useAudioOutputStore } from '@client/stores/audioOutput';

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
  slider: { flex: 1, minWidth: 0 },
});

export function AudioOutputButton() {
  const classes = useStyles();
  const { t } = useTranslation();
  const engine = useAudioEngine();
  const { blocked, elsewhere } = useAudioEngineState();
  const volume = useAudioOutputStore((state) => state.volume);
  const muted = useAudioOutputStore((state) => state.muted);
  const setVolume = useAudioOutputStore((state) => state.setVolume);
  const setMuted = useAudioOutputStore((state) => state.setMuted);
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
          <Slider
            className={classes.slider}
            aria-label={t('audio.output.volume')}
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(_, data) => setVolume(data.value / 100)}
          />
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
