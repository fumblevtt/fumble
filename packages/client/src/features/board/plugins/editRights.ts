import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { LayeredElement } from '@fumblevtt/shared';
import type { ElementChange } from '../excalidraw/elementChanges';

export type BoardViewer = {
  userId: string | undefined;
  canDraw: boolean;
  canEditAll: boolean;
  canManageTokens: boolean;
  canMoveOwnTokens: boolean;
};

export type EditRight = 'none' | 'move' | 'edit';

const MOVE_FIELDS: ReadonlySet<string> = new Set(['x', 'y', 'version', 'versionNonce', 'updated']);
// Excalidraw changes these itself, e.g. when an image loads or an arrow binds, not the user.
const EDITOR_FIELDS: ReadonlySet<string> = new Set([
  'created',
  'fileId',
  'locked',
  'status',
  'boundElements',
]);

const isToken = ({ customData }: { customData?: object }) =>
  !!customData && 'token' in customData && !!customData.token;

export function editRightOf(element: LayeredElement, viewer: BoardViewer): EditRight {
  const isOwn = viewer.userId !== undefined && element.customData?.ownerId === viewer.userId;
  if (isToken(element)) {
    if (viewer.canManageTokens) return 'edit';
    return isOwn && viewer.canMoveOwnTokens ? 'move' : 'none';
  }
  if (viewer.canEditAll) return 'edit';
  if (!isOwn) return 'none';
  return viewer.canDraw ? 'edit' : 'move';
}

export function isMove(changes: Partial<OrderedExcalidrawElement>): boolean {
  return Object.keys(changes).every((field) => MOVE_FIELDS.has(field) || EDITOR_FIELDS.has(field));
}

/** The right is the viewer's on the element as stored, so a change cannot grant it. */
export function mayChange(
  change: ElementChange,
  stored: LayeredElement | undefined,
  viewer: BoardViewer,
): boolean {
  if (change.type === 'create') {
    return isToken(change.element) ? viewer.canManageTokens : viewer.canDraw;
  }
  if (!stored) return change.type === 'delete';
  const right = editRightOf(stored, viewer);
  if (change.type === 'delete') return right === 'edit';
  return right === 'edit' || (right === 'move' && isMove(change.changes));
}
