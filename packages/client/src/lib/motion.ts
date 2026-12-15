import {
  createPresenceComponent,
  type GriffelStyle,
  motionTokens,
  tokens,
} from '@fluentui/react-components';

const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce)';

export const transition = (
  property: string,
  duration: string = tokens.durationFaster,
): GriffelStyle => ({
  transitionProperty: property,
  transitionDuration: duration,
  transitionTimingFunction: tokens.curveEasyEase,
  [REDUCED_MOTION]: { transitionDuration: '0.01ms' },
});

/** Plays once when the element (or pseudo-element) appears; there is no exit. */
export const mountIn = (
  keyframes: GriffelStyle['animationName'],
  duration: string = tokens.durationNormal,
  easing: string = tokens.curveDecelerateMid,
): GriffelStyle => ({
  animationName: keyframes,
  animationDuration: duration,
  animationTimingFunction: easing,
  [REDUCED_MOTION]: { animationName: 'none' },
});

export function animateIn(
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate(keyframes, options);
}

// Animates `translate`, not `transform`, so it composes with a child's own centering transform.
export const FadeRise = createPresenceComponent({
  enter: {
    keyframes: [
      { opacity: 0, translate: '0 4px' },
      { opacity: 1, translate: '0 0' },
    ],
    duration: motionTokens.durationFast,
    easing: motionTokens.curveDecelerateMid,
  },
  exit: {
    keyframes: [{ opacity: 1 }, { opacity: 0 }],
    duration: motionTokens.durationFaster,
    easing: motionTokens.curveAccelerateMid,
  },
});
