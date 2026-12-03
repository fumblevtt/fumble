import { useWheelSteps } from '@client/hooks/useWheelSteps';
import { WAVEFORM_BARS } from '@fumblevtt/shared';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { type KeyboardEvent, type MouseEvent, type Ref, useEffect, useRef } from 'react';
import { useAudioEngine, useAudioEngineState } from '../hooks/useRoomAudio';
import { formatTime } from '../utils/playback';

const SEEK_STEP = 5;
const FLAT_PEAKS: readonly number[] = Array.from({ length: WAVEFORM_BARS }, () => 12);

const useStyles = makeStyles({
  waveform: {
    position: 'relative',
    minWidth: 0,
    height: '28px',
    marginLeft: tokens.spacingHorizontalXS,
    cursor: 'pointer',
    borderRadius: tokens.borderRadiusSmall,
    ':focus-visible': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
    },
  },
  bars: { position: 'absolute', inset: 0, width: '100%', height: '100%' },
  remaining: { fill: tokens.colorNeutralStroke1 },
  played: { fill: tokens.colorBrandForeground1, clipPath: 'inset(0 100% 0 0)' },
  time: {
    position: 'absolute',
    right: '2px',
    bottom: '1px',
    paddingLeft: '3px',
    paddingRight: '3px',
    borderRadius: tokens.borderRadiusSmall,
    fontSize: '10px',
    lineHeight: '13px',
    fontVariantNumeric: 'tabular-nums',
    pointerEvents: 'none',
    color: tokens.colorNeutralForeground2,
    backgroundColor: `color-mix(in srgb, ${tokens.colorNeutralBackground1} 80%, transparent)`,
  },
});

function Bars({
  ref,
  peaks,
  className,
}: {
  ref?: Ref<SVGSVGElement>;
  peaks: readonly number[];
  className: string;
}) {
  const classes = useStyles();
  return (
    <svg
      ref={ref}
      className={mergeClasses(classes.bars, className)}
      viewBox={`0 0 ${peaks.length} 100`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {peaks.map((peak, index) => {
        const height = Math.max(4, peak);
        return (
          <rect
            key={index}
            x={index + 0.15}
            y={(100 - height) / 2}
            width={0.7}
            height={height}
          />
        );
      })}
    </svg>
  );
}

export function Waveform({
  playbackKey,
  label,
  peaks,
  duration,
  onSeek,
}: {
  playbackKey: string;
  label: string;
  peaks: readonly number[] | null;
  duration: number | null;
  onSeek: (position: number) => void;
}) {
  const classes = useStyles();
  const engine = useAudioEngine();
  const { tracks } = useAudioEngineState();
  const status = tracks[playbackKey];
  const isPlaying = !!status && !status.paused && !status.ended && !status.failed;
  const sliderRef = useRef<HTMLDivElement>(null);
  const playedRef = useRef<SVGSVGElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const shown = peaks?.length ? peaks : FLAT_PEAKS;

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const timing = engine.getTiming(playbackKey, duration);
      const slider = sliderRef.current;
      const played = playedRef.current;
      const time = timeRef.current;
      if (timing && slider && played && time) {
        const ratio = Math.min(1, Math.max(0, timing.position / timing.duration));
        const text = `${formatTime(timing.position)} / ${formatTime(timing.duration)}`;
        played.style.clipPath = `inset(0 ${(1 - ratio) * 100}% 0 0)`;
        slider.setAttribute('aria-valuemax', String(Math.round(timing.duration)));
        slider.setAttribute('aria-valuenow', String(Math.round(timing.position)));
        slider.setAttribute('aria-valuetext', text);
        time.textContent = text;
      } else {
        if (played) played.style.clipPath = 'inset(0 100% 0 0)';
        slider?.setAttribute('aria-valuenow', '0');
        slider?.setAttribute('aria-valuetext', '');
        if (time) time.textContent = '';
      }
      if (isPlaying && timing) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [engine, playbackKey, duration, isPlaying, status]);

  useWheelSteps(sliderRef, (direction) => {
    const timing = engine.getTiming(playbackKey, duration);
    if (!timing) return;
    onSeek(Math.min(Math.max(0, timing.position + direction * SEEK_STEP), timing.duration));
  });

  const seekBy = (event: KeyboardEvent<HTMLDivElement>) => {
    const timing = engine.getTiming(playbackKey, duration);
    if (!timing) return;
    const target: Record<string, number> = {
      ArrowLeft: timing.position - SEEK_STEP,
      ArrowDown: timing.position - SEEK_STEP,
      ArrowRight: timing.position + SEEK_STEP,
      ArrowUp: timing.position + SEEK_STEP,
      Home: 0,
      End: timing.duration - 1,
    };
    const position = target[event.key];
    if (position === undefined) return;
    event.preventDefault();
    onSeek(Math.min(Math.max(0, position), timing.duration));
  };

  const seekTo = (event: MouseEvent<HTMLDivElement>) => {
    const timing = engine.getTiming(playbackKey, duration);
    if (!timing) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    onSeek(ratio * timing.duration);
  };

  return (
    <div
      ref={sliderRef}
      className={classes.waveform}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration ?? 0)}
      aria-valuenow={0}
      onClick={seekTo}
      onKeyDown={seekBy}
    >
      <Bars
        peaks={shown}
        className={classes.remaining}
      />
      <Bars
        ref={playedRef}
        peaks={shown}
        className={classes.played}
      />
      <span
        ref={timeRef}
        className={classes.time}
        aria-hidden
      />
    </div>
  );
}
