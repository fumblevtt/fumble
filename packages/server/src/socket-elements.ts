import {
  type ElementActions,
  isRoomAdmin,
  isTokenFileId,
  type LayeredElement,
  Layers,
  Permission,
} from '@fumblevtt/shared';

export const isHidden = (element: LayeredElement | undefined) =>
  element?.customData?.layerId === Layers.GM;

export type ElementViewer = { isAdmin: boolean; canSeeLink: (link: string) => boolean };

function getPlayerElementAction(
  update: ElementActions,
  before: LayeredElement | undefined,
  after: LayeredElement | undefined,
): ElementActions | null {
  const [action, id] = update;
  const wasHidden = isHidden(before);
  if (action === 'delete') return wasHidden ? null : update;
  if (isHidden(after)) return wasHidden || !before ? null : ['delete', id];
  if (wasHidden && after) return ['create', id, after];
  return update;
}

export function hideLink(
  action: ElementActions,
  canSeeLink: ElementViewer['canSeeLink'],
): ElementActions {
  if (action[0] === 'delete' || !action[2].link || canSeeLink(action[2].link)) return action;
  return action[0] === 'create'
    ? ['create', action[1], { ...action[2], link: null }]
    : ['update', action[1], { ...action[2], link: null }];
}

export function projectElementAction(
  update: ElementActions,
  before: LayeredElement | undefined,
  after: LayeredElement | undefined,
  viewer: ElementViewer,
): ElementActions | null {
  if (viewer.isAdmin) return update;
  const action = getPlayerElementAction(update, before, after);
  return action && hideLink(action, viewer.canSeeLink);
}

const MOVE_FIELDS = ['x', 'y', 'version', 'versionNonce', 'updated'] as const;
type ElementMove = {
  -readonly [Field in (typeof MOVE_FIELDS)[number]]?: LayeredElement[Field];
};

export const restoreElement = (
  id: string,
  before: LayeredElement | undefined,
  role: string | null | undefined,
): ElementActions =>
  before && (isRoomAdmin(role) || !isHidden(before)) ? ['create', id, before] : ['delete', id];

export function authorizeElementAction(
  update: ElementActions,
  before: LayeredElement | undefined,
  user: { userId: string; role: string | null | undefined; canDraw: boolean },
): { action: ElementActions | null; correction: ElementActions | null } {
  const [type, id] = update;
  const restore = () => restoreElement(id, before, user.role);
  if (type === 'create' && update[2].id !== id) return { action: null, correction: restore() };
  if (type === 'update' && Object.hasOwn(update[2], 'id')) {
    const { id: _id, ...data } = update[2];
    return authorizeElementAction(['update', id, data], before, user);
  }
  if (!isRoomAdmin(user.role) && isHidden(before)) return { action: null, correction: restore() };
  const isToken = !!before?.customData?.token;
  const setsTokenFile =
    type !== 'delete' && 'fileId' in update[2] && isTokenFileId(update[2].fileId);
  const createsToken =
    (type === 'create' && !!update[2].customData?.token) || (!isToken && setsTokenFile);
  if (isRoomAdmin(user.role) && (isToken || createsToken)) {
    return { action: update, correction: null };
  }
  if (createsToken) return { action: null, correction: restore() };
  if (isToken && user.role !== Permission.Player) return { action: null, correction: restore() };
  if (!user.canDraw || isToken) {
    if (type !== 'update' || !before || before.customData?.ownerId !== user.userId) {
      return { action: null, correction: type === 'update' && !before ? null : restore() };
    }
    const data = update[2];
    const fields = Object.keys(data);
    const move: ElementMove = {};
    for (const field of MOVE_FIELDS) {
      if (Object.hasOwn(data, field)) move[field] = data[field];
    }
    if (!('x' in move) && !('y' in move)) return { action: null, correction: restore() };
    return {
      action: ['update', id, move],
      correction:
        fields.length > Object.keys(move).length ? ['create', id, { ...before, ...move }] : null,
    };
  }
  if (isRoomAdmin(user.role)) return { action: update, correction: null };
  if (type === 'create') {
    if (before && before.customData?.ownerId !== user.userId) {
      return { action: null, correction: restore() };
    }
    const data = update[2];
    const layerId =
      data.customData?.layerId && data.customData.layerId !== Layers.GM
        ? data.customData.layerId
        : Layers.Token;
    const element = {
      ...data,
      customData: { ...data.customData, ownerId: user.userId, layerId },
    };
    const changed =
      data.customData?.ownerId !== user.userId || data.customData?.layerId !== layerId;
    return {
      action: ['create', id, element],
      correction: changed ? ['create', id, element] : null,
    };
  }
  if (!before || before.customData?.ownerId !== user.userId) {
    return { action: null, correction: before ? restore() : null };
  }
  if (type === 'update' && update[2].customData) {
    const { customData: _customData, ...rest } = update[2];
    return {
      action: ['update', id, rest],
      correction: ['create', id, Object.assign({}, before, rest)],
    };
  }
  return { action: update, correction: null };
}
