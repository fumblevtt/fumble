import { describe, expect, test } from 'bun:test';
import { cropImageStyle, cropRegion, cropTravel } from './crop';

describe('crop preview', () => {
  test('shows the full image without offset at default zoom', () => {
    expect(cropImageStyle({ x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      width: '100%',
      height: '100%',
      left: '0%',
      top: '0%',
      objectPosition: '50% 50%',
    });
  });

  test('centers a zoomed image and pans to the crop boundaries', () => {
    expect(cropImageStyle({ x: 0.5, y: 0.5, zoom: 2 })).toEqual({
      width: '200%',
      height: '200%',
      left: '-50%',
      top: '-50%',
      objectPosition: '50% 50%',
    });
    expect(cropImageStyle({ x: 0, y: 1, zoom: 2 })).toEqual({
      width: '200%',
      height: '200%',
      left: '0%',
      top: '-100%',
      objectPosition: '0% 100%',
    });
  });
});

describe('crop travel', () => {
  test('cannot pan a square image at default zoom', () => {
    expect(cropTravel(1, 400, 400, 200)).toEqual({ x: 0, y: 0 });
  });

  test('pans a wide image horizontally at default zoom, as the rendered image does', () => {
    expect(cropTravel(1, 800, 400, 200)).toEqual({ x: 200, y: 0 });
  });

  test('pans by the zoomed overflow in both directions', () => {
    expect(cropTravel(2, 800, 400, 200)).toEqual({ x: 600, y: 200 });
  });

  test('pans a square image vertically in a wide frame', () => {
    expect(cropTravel(1, 400, 400, 200, 100)).toEqual({ x: 0, y: 100 });
  });
});

describe('crop region', () => {
  test('takes the centered square of a wide image by default', () => {
    expect(cropRegion(800, 400, { x: 0.5, y: 0.5, zoom: 1 })).toEqual({
      x: 200,
      y: 0,
      width: 400,
      height: 400,
    });
  });

  test('takes a smaller square at the chosen position when zoomed', () => {
    expect(cropRegion(800, 400, { x: 0, y: 1, zoom: 2 })).toEqual({
      x: 0,
      y: 200,
      width: 200,
      height: 200,
    });
  });

  test('takes a region of the frame aspect from a square image', () => {
    expect(cropRegion(400, 400, { x: 0.5, y: 0, zoom: 1 }, 2)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 200,
    });
  });
});
