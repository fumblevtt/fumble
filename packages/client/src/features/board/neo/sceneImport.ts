import { BOARD_LAYER_IDS, BoardLayer } from '@fumblevtt/shared';
import { convertExcalidraw, type DocumentRecord, type ImportOptions } from '@drawback/core';
import type { BoardEditor } from './boardEditor';

const BUNDLE_FORMAT = 'interactive-canvas-bundle';
const FIT_PADDING = 48;

export type SceneFile = {
  name: string;
  /** Saved from a Fumble scene: it has the board layers every scene has. */
  fromScene: boolean;
  merge: (options: ImportOptions) => Promise<unknown>;
};

const isBundle = (value: unknown) =>
  typeof value === 'object' && value !== null && Reflect.get(value, 'format') === BUNDLE_FORMAT;

function hasBoardLayers(records: readonly DocumentRecord[]) {
  const topLayers = new Set<string>(
    records.flatMap((record) =>
      record.kind === 'layer' && record.parentId === undefined ? [record.id] : [],
    ),
  );
  return [...BOARD_LAYER_IDS].every((id) => topLayers.has(id));
}

/** Reads and checks a document or bundle file, without changing the scene. */
export async function readSceneFile(editor: BoardEditor, file: File): Promise<SceneFile> {
  const parsed = convertExcalidraw(JSON.parse(await file.text()));
  const bundle = isBundle(parsed);
  const records = bundle
    ? editor.io.parseBundle(parsed).file.document.records
    : editor.io.parse(parsed).document.records;
  return {
    name: file.name.replace(/\.(drawback|excalidraw|(bundle\.)?json)$/i, ''),
    fromScene: hasBoardLayers(records),
    merge: async (options) =>
      bundle ? editor.io.importBundle(parsed, options) : editor.io.importDocument(parsed, options),
  };
}

export function sceneHasContent(editor: BoardEditor) {
  return (
    editor.elements.query({ includeHidden: true }).length > 0 ||
    editor.layers.list().some((layer) => !BOARD_LAYER_IDS.has(layer.id))
  );
}

/**
 * A scene's own file replaces the scene, layer for layer. Any other drawing goes into a new layer
 * inside the GM layer, so players only see what the gamemaster later moves out of it.
 */
export async function importSceneFile(editor: BoardEditor, scene: SceneFile) {
  if (scene.fromScene) {
    await replaceScene(editor, scene);
  } else {
    const layer = editor.layers.create({ name: scene.name, parentId: BoardLayer.GM });
    try {
      await scene.merge({ mode: 'merge', into: layer });
    } catch (error) {
      editor.layers.delete(layer);
      throw error;
    }
  }
  await editor.viewport.zoomToFit({ padding: FIT_PADDING, maxZoom: 1 });
}

/** The old content goes only once the new is in: a file the scene turns down leaves it as it was. */
async function replaceScene(editor: BoardEditor, scene: SceneFile) {
  const layers = editor.layers
    .list()
    .filter((layer) => layer.parentId !== undefined && BOARD_LAYER_IDS.has(layer.parentId))
    .map((layer) => layer.id);
  const elements = editor.elements
    .query({ includeHidden: true })
    .filter((element) => BOARD_LAYER_IDS.has(element.layerId))
    .map((element) => element.id);
  const groups = editor.groups.list().map((group) => group.id);

  await scene.merge({ mode: 'merge', reuseLayers: true, mergeSettings: true });

  editor.transact(
    (transaction) => {
      for (const id of layers) editor.layers.delete(id, { elements: 'delete' });
      for (const id of elements) transaction.elements.delete(id);
      for (const id of groups) transaction.groups.delete(id);
    },
    { label: 'Replace scene' },
  );
}
