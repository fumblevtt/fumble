import {
  asDocumentId,
  asLayerId,
  createEditor,
  type DocumentSnapshot,
  type LayerId,
} from '@neo-excalidraw/core';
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

export const GRID_SIZE = 50;

export function createSceneDocument(id: string): DocumentSnapshot {
  const editor = createEditor({ elements: boardElements });
  try {
    const initial = editor.layers.list().map((layer) => layer.id);
    editor.transact((transaction) => {
      for (const layer of BOARD_LAYERS) transaction.layers.create(layer);
      for (const layerId of initial) transaction.layers.delete(layerId);
    });
    editor.grid.set({ type: 'square', size: GRID_SIZE, majorEvery: 5, visible: false });
    return { ...editor.document.serialize(), id: asDocumentId(id) };
  } finally {
    editor.dispose();
  }
}
