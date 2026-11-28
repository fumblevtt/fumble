import { useRingRgb } from '@client/utils/userAppearance';
import type {
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw/types';
import type { LayeredElement, TokenAppearance } from '@fumblevtt/shared';
import { hashKey, type QueryObserverResult, useQueries } from '@tanstack/react-query';
import { useMemo } from 'react';
import { tokenImageQuery } from '@client/features/tokens/utils/tokenImage';

export type TokenFiles = Readonly<Record<string, BinaryFileData>>;

export type BoardViewer = {
  userId: string | undefined;
  canEditAll: boolean;
  canManageTokens: boolean;
  canMoveOwnTokens: boolean;
  tokenFiles: TokenFiles;
};

export const fileIdOf = (element: Partial<LayeredElement> | undefined) =>
  element && 'fileId' in element ? element.fileId : undefined;

export function toBoardElement(element: LayeredElement, viewer: BoardViewer): LayeredElement {
  const isToken = !!element.customData?.token;
  const canEdit = viewer.canEditAll || (isToken && viewer.canManageTokens);
  const isOwn =
    viewer.userId !== undefined &&
    element.customData?.ownerId === viewer.userId &&
    (!isToken || viewer.canMoveOwnTokens);
  const locked = element.locked || (!canEdit && !isOwn);
  const token = viewer.tokenFiles[element.id];
  return {
    ...element,
    ...(token && { fileId: token.id }),
    locked,
    customData: { ...element.customData, eventSource: 'remote' },
  };
}

export function asRemoteElements(elements: readonly LayeredElement[], viewer: BoardViewer) {
  return elements.map((element) => toBoardElement(structuredClone(element), viewer));
}

export function renderStoredElements(
  api: ExcalidrawImperativeAPI,
  elements: Readonly<Record<string, LayeredElement>>,
  viewer: BoardViewer,
) {
  api.updateScene({
    elements: Object.values(elements).map((element) => toBoardElement(element, viewer)),
    captureUpdate: 'NEVER',
  });
}

export const indexTokenFiles = (files: TokenFiles): BinaryFiles =>
  Object.fromEntries(Object.values(files).map((file) => [file.id, file]));

const shownFileIds = new WeakMap<ExcalidrawImperativeAPI, Set<string>>();

async function decodeFile(file: BinaryFileData, shown: Set<string>) {
  const image = new Image();
  image.src = file.dataURL;
  try {
    await image.decode();
  } catch (error) {
    shown.delete(file.id);
    console.error(`Failed to load image ${file.id}`, error);
  }
}

// Excalidraw keeps the placeholder drawn for element copies made while an image loads, so redraw fresh copies once decoded.
export function showFiles(api: ExcalidrawImperativeAPI, files: BinaryFileData[]) {
  api.addFiles(files);
  const shown = shownFileIds.get(api) ?? new Set<string>();
  shownFileIds.set(api, shown);
  const added = files.filter((file) => !shown.has(file.id));
  if (!added.length) return;
  for (const file of added) shown.add(file.id);
  void Promise.all(added.map((file) => decodeFile(file, shown))).then(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        api.updateScene({
          elements: api.getSceneElementsIncludingDeleted().map((element) => ({ ...element })),
          captureUpdate: 'NEVER',
        }),
      ),
    );
  });
}

export const showTokens = (api: ExcalidrawImperativeAPI, viewer: BoardViewer) =>
  showFiles(api, Object.values(viewer.tokenFiles));

const fileDataOf = (results: QueryObserverResult<BinaryFileData>[]) =>
  results.map((result) => result.data);

export function useTokenFiles(elements: readonly LayeredElement[]): TokenFiles {
  const ringRgb = useRingRgb();
  const looks = useMemo(() => {
    const byKey = new Map<string, { appearance: TokenAppearance; elementIds: string[] }>();
    for (const element of elements) {
      const appearance = element.customData?.token?.appearance;
      if (!appearance) continue;
      const key = hashKey([appearance, ringRgb(appearance.ringColor)]);
      const look = byKey.get(key) ?? { appearance, elementIds: [] };
      look.elementIds.push(element.id);
      byKey.set(key, look);
    }
    return [...byKey.values()];
  }, [elements, ringRgb]);
  const files = useQueries({
    queries: looks.map(({ appearance }) =>
      tokenImageQuery(appearance, ringRgb(appearance.ringColor)),
    ),
    combine: fileDataOf,
  });
  return useMemo(
    () =>
      Object.fromEntries(
        looks.flatMap(({ elementIds }, index) => {
          const file = files[index];
          return file ? elementIds.map((elementId) => [elementId, file]) : [];
        }),
      ),
    [looks, files],
  );
}
