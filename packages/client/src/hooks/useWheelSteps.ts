import { type RefObject, useEffect, useEffectEvent } from 'react';

/** Wheel travel per step: one notch of a mouse wheel, a short swipe on a touchpad. */
const STEP_DISTANCE = 50;
const LINE_HEIGHT = 16;

const pixels = (event: WheelEvent, delta: number) =>
  event.deltaMode === WheelEvent.DOM_DELTA_LINE
    ? delta * LINE_HEIGHT
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? delta * window.innerHeight
      : delta;

/**
 * Turns the wheel over an element into steps: 1 for up or right, -1 for down or left. The page
 * does not scroll while the wheel is over it.
 */
export function useWheelSteps(
  ref: RefObject<HTMLElement | null>,
  onStep: (direction: 1 | -1) => void,
) {
  const step = useEffectEvent(onStep);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let travelled = 0;
    const listener = (event: WheelEvent) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const delta = pixels(event, horizontal ? event.deltaX : -event.deltaY);
      if (delta === 0) return;
      event.preventDefault();
      if (Math.sign(delta) !== Math.sign(travelled)) travelled = 0;
      travelled += delta;
      if (Math.abs(travelled) < STEP_DISTANCE) return;
      travelled = 0;
      step(delta > 0 ? 1 : -1);
    };
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, [ref]);
}
