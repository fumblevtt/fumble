import { type ElementActions, isTokenFileId, type LayeredElement } from '@fumblevtt/shared';
import { placedTokenValidator } from './modules/token/model';
import { TokenService } from './modules/token/service';
import { PlayerService } from './modules/player/service';
import { restoreElement } from './socket-elements';
import { TokenLibrary } from './storage/token-library';

const isTokenElement = (element: LayeredElement | undefined) =>
  !!element?.customData?.token || (element?.type === 'image' && isTokenFileId(element.fileId));

export function projectTokenAction(
  roomId: string,
  action: ElementActions,
  before: LayeredElement | undefined,
  role: string | null | undefined,
): { action: ElementActions | null; correction: ElementActions | null } {
  const unchanged = { action, correction: null };
  const [type, id] = action;
  if (type === 'delete') return unchanged;
  if (type === 'update' && !action[2].customData && !('fileId' in action[2])) return unchanged;
  const element =
    type === 'create'
      ? action[2]
      : before &&
        Object.assign({}, before, action[2], {
          customData: { ...before.customData, ...action[2].customData },
        });
  if (!element || (!isTokenElement(before) && !isTokenElement(element))) return unchanged;
  const placed = element.customData?.token;
  const ownerId = element.customData?.ownerId;
  const valid =
    !!placed &&
    element.type === 'image' &&
    placedTokenValidator.Check(placed) &&
    TokenService.validAppearance(placed.appearance) &&
    (!placed.templateId || !!TokenLibrary.find(roomId, placed.templateId)) &&
    (!ownerId || !!PlayerService.get({ roomId, userId: ownerId }));
  if (!valid) {
    console.warn(`Rejected invalid token change in room ${roomId}`);
    return { action: null, correction: restoreElement(id, before, role) };
  }

  const projected = TokenLibrary.project(roomId, element);
  const correction: ElementActions | null =
    JSON.stringify(projected) === JSON.stringify(element) ? null : ['create', id, projected];
  if (type === 'create') return { action: ['create', id, projected], correction };
  return {
    action: [
      'update',
      id,
      {
        ...action[2],
        customData: projected.customData,
        ...(projected.type === 'image' && { fileId: projected.fileId }),
      },
    ],
    correction,
  };
}
