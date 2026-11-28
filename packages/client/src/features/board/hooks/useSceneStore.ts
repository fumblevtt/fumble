import type { RoomState } from '@client/api/room/useRoomState';
import type { BinaryFileData, BinaryFiles } from '@excalidraw/excalidraw/types';
import { byIndex, type ElementActions, type LayeredElement } from '@fumblevtt/shared';
import { useCallback, useState } from 'react';

const NO_ELEMENTS: readonly LayeredElement[] = [];

export function createSceneStore() {
  let elements: Record<string, LayeredElement> = {};
  let files: BinaryFiles = {};

  return {
    load(snapshot: Pick<RoomState, 'elements' | 'files'>) {
      elements = Object.fromEntries(
        snapshot.elements.map((element) => [element.id, structuredClone(element)]),
      );
      files = { ...snapshot.files };
    },
    get: (id: string): LayeredElement | undefined => elements[id],
    // Sorted on read, as a remote change of an element's index moves it in the stack.
    elements: (): readonly LayeredElement[] => Object.values(elements).sort(byIndex),
    apply(action: ElementActions) {
      const [type, id] = action;
      if (type === 'create') elements[id] = action[2];
      if (type === 'delete') delete elements[id];
      const current = elements[id];
      if (type === 'update' && current) {
        elements[id] = {
          ...current,
          ...action[2],
          customData: { ...current.customData, ...action[2].customData },
        } as LayeredElement;
      }
    },
    file: (id: string): BinaryFileData | undefined => files[id],
    files: (): readonly BinaryFileData[] => Object.values(files),
    setFile(id: string, file: BinaryFileData) {
      files[id] = file;
    },
    deleteFile(id: string) {
      delete files[id];
    },
  };
}

export type SceneStore = ReturnType<typeof createSceneStore>;

/** Kept outside React state, so dragging stays fast; only token changes render. */
export function useSceneStore(state: RoomState | undefined): {
  store: SceneStore;
  tokenElements: readonly LayeredElement[];
  tokensChanged: () => void;
} {
  const [store] = useState(createSceneStore);
  const [tokenChange, setTokenChange] = useState<{
    snapshot: unknown;
    elements: readonly LayeredElement[];
  } | null>(null);

  const tokensChanged = useCallback(
    () => setTokenChange({ snapshot: state, elements: store.elements() }),
    [state, store],
  );
  const tokenElements =
    tokenChange && tokenChange.snapshot === state
      ? tokenChange.elements
      : (state?.elements ?? NO_ELEMENTS);

  return { store, tokenElements, tokensChanged };
}
