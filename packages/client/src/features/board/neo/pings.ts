import type { AnyEditor } from '@neo-excalidraw/core';
import { defineOverlayRenderer } from '@neo-excalidraw/canvas';

export const PING_KIND = 'fumble.ping';
const PING_DURATION = 1000;
const PING_RADIUS = 50;

export function addPing(editor: AnyEditor, x: number, y: number, color: string) {
  const start = editor.overlays.now();
  editor.overlays.add({
    kind: PING_KIND,
    space: 'screen',
    band: 'top',
    data: { x, y, color, start },
    expiresAt: start + PING_DURATION,
  });
}

export const pingRenderer = defineOverlayRenderer(PING_KIND, {
  draw(context, overlay, { editor, now }) {
    const { x, y, color, start } = overlay.data ?? {};
    if (typeof x !== 'number' || typeof y !== 'number' || typeof start !== 'number') return;
    const progress = Math.min(1, Math.max(0, (now - start) / PING_DURATION));
    const point = editor.viewport.worldToScreen({ x, y });
    context.globalAlpha = 1 - progress;
    context.fillStyle = typeof color === 'string' ? color : 'rgb(0, 120, 212)';
    context.beginPath();
    context.arc(point.x, point.y, PING_RADIUS * progress, 0, Math.PI * 2);
    context.fill();
  },
  animated: (overlay, { now }) => now < (overlay.expiresAt ?? 0),
});
