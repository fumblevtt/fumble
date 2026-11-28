import type { BinaryFileData, BinaryFiles } from '@excalidraw/excalidraw/types';

export type FileChange =
  { type: 'create' | 'update'; id: string; file: BinaryFileData } | { type: 'delete'; id: string };

// Excalidraw's increments hold elements only, so files are compared with the last ones seen.
export function createFileTracker() {
  let known: BinaryFiles = {};

  return {
    reset(files: BinaryFiles) {
      known = { ...files };
    },

    changes(files: BinaryFiles, usedFileIds: ReadonlySet<string>): FileChange[] {
      const changes: FileChange[] = [];
      for (const [id, file] of Object.entries(files)) {
        const previous = known[id];
        if (!usedFileIds.has(id)) {
          if (!previous) continue;
          delete known[id];
          changes.push({ type: 'delete', id });
          continue;
        }
        if (previous && previous.lastRetrieved === file.lastRetrieved) continue;
        known[id] = structuredClone(file);
        changes.push({ type: previous ? 'update' : 'create', id, file });
      }
      return changes;
    },
  };
}
