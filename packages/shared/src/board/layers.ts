import {
  asDocumentId,
  asLayerId,
  createEditor,
  type DocumentSnapshot,
  type LayerId,
  type RecordLookup,
} from '@drawback/core';
import { boardElements } from './elements';

export const BoardLayer = {
  Background: asLayerId('background'),
  GM: asLayerId('gm'),
  Token: asLayerId('token'),
} as const;

export const BOARD_LAYERS: readonly { id: LayerId; name: string }[] = [
  { id: BoardLayer.Background, name: 'Background' },
  { id: BoardLayer.GM, name: 'GM' },
  { id: BoardLayer.Token, name: 'Token' },
];

export const BOARD_LAYER_IDS: ReadonlySet<string> = new Set(BOARD_LAYERS.map((layer) => layer.id));

export function boardLayerOf(layerId: LayerId, get: RecordLookup): LayerId | undefined {
  const seen = new Set<LayerId>();
  let current: LayerId | undefined = layerId;
  while (current !== undefined && !seen.has(current)) {
    if (BOARD_LAYER_IDS.has(current)) return current;
    seen.add(current);
    const record = get('layer', current);
    current = record?.kind === 'layer' ? record.parentId : undefined;
  }
  return undefined;
}

export const GRID_SIZE = 50;

export function createSceneDocument(id: string): DocumentSnapshot {
  const editor = createEditor({ elements: boardElements });
  try {
    const initial = editor.layers.list().map((layer) => layer.id);
    editor.transact((transaction) => {
      for (const layer of BOARD_LAYERS) transaction.layers.create(layer);
      for (const layerId of initial) transaction.layers.delete(layerId);
    });
    editor.grid.set({
      type: 'square',
      size: GRID_SIZE,
      majorEvery: 5,
      visible: false,
      placement: { aboveLayer: BoardLayer.Background },
    });
    return { ...editor.document.serialize(), id: asDocumentId(id) };
  } finally {
    editor.dispose();
  }
}
