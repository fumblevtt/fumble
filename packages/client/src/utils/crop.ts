import type { ImageCrop } from '@fumblevtt/shared';

export function cropRegion(width: number, height: number, crop: ImageCrop, aspect = 1) {
  const regionWidth = Math.min(width, height * aspect) / crop.zoom;
  const regionHeight = regionWidth / aspect;
  return {
    x: (width - regionWidth) * crop.x,
    y: (height - regionHeight) * crop.y,
    width: regionWidth,
    height: regionHeight,
  };
}

export function cropImageStyle(crop: ImageCrop) {
  return {
    width: `${crop.zoom * 100}%`,
    height: `${crop.zoom * 100}%`,
    left: `${-crop.x * (crop.zoom - 1) * 100}%`,
    top: `${-crop.y * (crop.zoom - 1) * 100}%`,
    objectPosition: `${crop.x * 100}% ${crop.y * 100}%`,
  };
}

/** A crop's region, or the frame shown for it, in one coordinate space. */
export type Frame = { x: number; y: number; width: number; height: number };
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** The most a crop zooms in: its frame is then a tenth of the largest one. */
export const MAX_CROP_ZOOM = 10;

const clampTo = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** The crop a frame on a width × height image stands for; the inverse of `cropRegion`. */
export function cropOfFrame(frame: Frame, width: number, height: number, aspect = 1): ImageCrop {
  const largest = Math.min(width, height * aspect);
  const zoom = clampTo(largest / frame.width, 1, MAX_CROP_ZOOM);
  const regionWidth = largest / zoom;
  const regionHeight = regionWidth / aspect;
  const along = (offset: number, free: number) => (free > 0 ? clampTo(offset / free, 0, 1) : 0.5);
  return {
    x: along(frame.x, width - regionWidth),
    y: along(frame.y, height - regionHeight),
    zoom,
  };
}

/** The frame moved by dx, dy, kept on the image. */
export function moveFrame(frame: Frame, dx: number, dy: number, width: number, height: number) {
  return {
    ...frame,
    x: clampTo(frame.x + dx, 0, width - frame.width),
    y: clampTo(frame.y + dy, 0, height - frame.height),
  };
}

/**
 * The frame resized by dragging one corner to `point`: the opposite corner stays, the shape keeps
 * its aspect, and the frame stays on the image and no smaller than `minWidth`.
 */
export function resizeFrame(
  frame: Frame,
  corner: Corner,
  point: { x: number; y: number },
  width: number,
  height: number,
  aspect: number,
  minWidth: number,
): Frame {
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';
  const anchorX = west ? frame.x + frame.width : frame.x;
  const anchorY = north ? frame.y + frame.height : frame.y;
  const wanted = Math.max(Math.abs(point.x - anchorX), Math.abs(point.y - anchorY) * aspect);
  const roomX = west ? anchorX : width - anchorX;
  const roomY = (north ? anchorY : height - anchorY) * aspect;
  const next = clampTo(wanted, minWidth, Math.min(roomX, roomY));
  const nextHeight = next / aspect;
  return {
    x: west ? anchorX - next : anchorX,
    y: north ? anchorY - nextHeight : anchorY,
    width: next,
    height: nextHeight,
  };
}

/** The frame scaled around its centre (below 1: closer), kept on the image and within limits. */
export function scaleFrame(
  frame: Frame,
  factor: number,
  width: number,
  height: number,
  aspect: number,
  minWidth: number,
): Frame {
  const largest = Math.min(width, height * aspect);
  const next = clampTo(frame.width * factor, minWidth, largest);
  const nextHeight = next / aspect;
  const centerX = frame.x + frame.width / 2;
  const centerY = frame.y + frame.height / 2;
  return {
    x: clampTo(centerX - next / 2, 0, width - next),
    y: clampTo(centerY - nextHeight / 2, 0, height - nextHeight),
    width: next,
    height: nextHeight,
  };
}
