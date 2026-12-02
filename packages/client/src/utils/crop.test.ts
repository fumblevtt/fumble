import { describe, expect, test } from 'bun:test';
import {
  cropImageStyle,
  cropOfFrame,
  cropRegion,
  moveFrame,
  resizeFrame,
  scaleFrame,
} from './crop';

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

describe('crop frame', () => {
  const image = { width: 800, height: 400 };

  test('turns back into the crop it was drawn from', () => {
    for (const crop of [
      { x: 0.5, y: 0.5, zoom: 1 },
      { x: 0, y: 1, zoom: 2 },
      { x: 0.25, y: 0.75, zoom: 3.5 },
    ]) {
      for (const aspect of [1, 2]) {
        const frame = cropRegion(image.width, image.height, crop, aspect);
        const back = cropOfFrame(frame, image.width, image.height, aspect);
        expect(back.zoom).toBeCloseTo(crop.zoom);
        // A direction with no room to move keeps the centre.
        if (image.width > frame.width) expect(back.x).toBeCloseTo(crop.x);
        if (image.height > frame.height) expect(back.y).toBeCloseTo(crop.y);
      }
    }
  });

  test('moves, but not off the image', () => {
    const frame = { x: 100, y: 0, width: 400, height: 400 };
    expect(moveFrame(frame, 50, 50, 800, 400)).toEqual({ ...frame, x: 150 });
    expect(moveFrame(frame, -500, 0, 800, 400).x).toBe(0);
    expect(moveFrame(frame, 900, 0, 800, 400).x).toBe(400);
  });

  test('resizes from a corner, keeping the opposite corner and the shape', () => {
    const frame = { x: 200, y: 100, width: 200, height: 100 };
    // Dragging the bottom right corner out: the top left stays.
    expect(resizeFrame(frame, 'se', { x: 500, y: 220 }, 800, 400, 2, 20)).toEqual({
      x: 200,
      y: 100,
      width: 300,
      height: 150,
    });
    // The top left corner in: the bottom right stays.
    expect(resizeFrame(frame, 'nw', { x: 300, y: 150 }, 800, 400, 2, 20)).toEqual({
      x: 300,
      y: 150,
      width: 100,
      height: 50,
    });
  });

  test('resizes no further than the image and no smaller than the minimum', () => {
    const frame = { x: 200, y: 100, width: 200, height: 100 };
    // Room below is 300, so 600 wide at 2:1.
    expect(resizeFrame(frame, 'se', { x: 2000, y: 2000 }, 800, 400, 2, 20).width).toBe(600);
    expect(resizeFrame(frame, 'se', { x: 201, y: 101 }, 800, 400, 2, 20).width).toBe(20);
  });

  test('scales around its centre and stays on the image', () => {
    const frame = { x: 300, y: 100, width: 200, height: 200 };
    expect(scaleFrame(frame, 0.5, 800, 400, 1, 10)).toEqual({
      x: 350,
      y: 150,
      width: 100,
      height: 100,
    });
    // As large as fits, pushed back onto the image.
    expect(scaleFrame(frame, 10, 800, 400, 1, 10)).toEqual({
      x: 200,
      y: 0,
      width: 400,
      height: 400,
    });
  });
});
