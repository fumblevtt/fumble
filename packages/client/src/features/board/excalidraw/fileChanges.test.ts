import type { BinaryFileData, BinaryFiles } from '@excalidraw/excalidraw/types';
import { describe, expect, test } from 'bun:test';
import { createFileTracker } from './fileChanges';

const file = (id: string, lastRetrieved = 1) =>
  ({ id, mimeType: 'image/png', dataURL: 'data:', created: 1, lastRetrieved }) as BinaryFileData;
const files = (...list: BinaryFileData[]): BinaryFiles =>
  Object.fromEntries(list.map((entry) => [entry.id, entry]));

describe('createFileTracker', () => {
  test('reports new, changed and no longer used files, but not the starting ones', () => {
    const tracker = createFileTracker();
    tracker.reset(files(file('stored')));
    const used = new Set(['stored', 'new']);

    expect(tracker.changes(files(file('stored'), file('new')), used)).toEqual([
      { type: 'create', id: 'new', file: file('new') },
    ]);
    expect(tracker.changes(files(file('stored', 2), file('new')), used)).toEqual([
      { type: 'update', id: 'stored', file: file('stored', 2) },
    ]);
    expect(tracker.changes(files(file('stored', 2), file('new')), new Set(['new']))).toEqual([
      { type: 'delete', id: 'stored' },
    ]);
  });

  test('files no element uses are not new files', () => {
    const tracker = createFileTracker();
    expect(tracker.changes(files(file('loose')), new Set())).toEqual([]);
  });
});
