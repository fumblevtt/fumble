import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { LayeredElement } from '@fumblevtt/shared';

const MOVE_FIELDS = ['x', 'y', 'version', 'versionNonce', 'updated'] as const;
const BOARD_FIELDS: readonly string[] = ['fileId', 'locked', 'status', 'boundElements'];

type ElementMove = Pick<Partial<LayeredElement>, (typeof MOVE_FIELDS)[number]>;

export type PlayerTokenChange =
  { type: 'move'; move: ElementMove } | { type: 'ignored' } | { type: 'refused' };

export function playerTokenChange(change: Partial<OrderedExcalidrawElement>): PlayerTokenChange {
  const fields: readonly string[] = MOVE_FIELDS;
  const changed = Object.keys(change).filter((field) => !BOARD_FIELDS.includes(field));
  if (changed.some((field) => !fields.includes(field))) return { type: 'refused' };
  if (change.x === undefined && change.y === undefined) return { type: 'ignored' };
  const { x, y, version, versionNonce, updated } = change;
  return {
    type: 'move',
    move: {
      ...(x !== undefined && { x }),
      ...(y !== undefined && { y }),
      ...(version !== undefined && { version }),
      ...(versionNonce !== undefined && { versionNonce }),
      ...(updated !== undefined && { updated }),
    },
  };
}
