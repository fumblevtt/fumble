import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};

export const useIsFullscreen = () =>
  useSyncExternalStore(subscribe, () => document.fullscreenElement !== null);

/** Chromium only. */
type KeyboardLock = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };

/** In fullscreen, Chromium lets the app lock keys the browser otherwise keeps, as Ctrl+Tab. */
export async function toggleFullscreen() {
  const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
  if (document.fullscreenElement) {
    keyboard?.unlock?.();
    await document.exitFullscreen();
    return;
  }
  await document.documentElement.requestFullscreen();
  await keyboard?.lock?.(['Tab']).catch(() => undefined);
}
