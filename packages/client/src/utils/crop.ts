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

export function cropTravel(
  zoom: number,
  width: number,
  height: number,
  frameWidth: number,
  frameHeight = frameWidth,
) {
  const scale = zoom * Math.max(frameWidth / width, frameHeight / height);
  return { x: width * scale - frameWidth, y: height * scale - frameHeight };
}
