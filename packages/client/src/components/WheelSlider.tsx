import { useWheelSteps } from '@client/hooks/useWheelSteps';
import { Slider, type SliderProps } from '@fluentui/react-components';
import { useRef } from 'react';

const DEFAULT_MIN = 0;
const DEFAULT_MAX = 100;

export type WheelSliderProps = Omit<SliderProps, 'value' | 'onChange'> & {
  value: number;
  onChange: (value: number) => void;
  /** How far one wheel step moves it (default: `step`, else 1). */
  wheelStep?: number;
};

/** A slider the mouse wheel also moves, up or right for more. */
export function WheelSlider({
  value,
  onChange,
  wheelStep,
  min = DEFAULT_MIN,
  max = DEFAULT_MAX,
  step,
  disabled,
  ...props
}: WheelSliderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useWheelSteps(rootRef, (direction) => {
    if (disabled) return;
    const next = Math.min(max, Math.max(min, value + direction * (wheelStep ?? step ?? 1)));
    if (next !== value) onChange(next);
  });

  return (
    <Slider
      {...props}
      root={{ ref: rootRef }}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={value}
      onChange={(_, data) => onChange(data.value)}
    />
  );
}
