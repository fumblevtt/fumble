import {
  type BoardActor,
  boardActorJson,
  isRoomAdmin,
  Permission,
  RolePermission,
} from '@fumblevtt/shared';
import type { JsonValue } from '@neo-excalidraw/core';
import { getCurrentRole } from '@server/auth/role';
import { PermissionService } from '@server/modules/permission/service';

export type UserKey = { roomId: string; userId: string };

export const SERVER_ACTOR: JsonValue = boardActorJson({
  userId: 'fumble.server',
  role: Permission.Gamemaster,
  canDraw: true,
});

export function boardActorOf(user: UserKey): BoardActor {
  return {
    userId: user.userId,
    role: getCurrentRole(user),
    canDraw: PermissionService.can(user, RolePermission.Draw),
  };
}

export const isBoardAdmin = (actor: BoardActor) => isRoomAdmin(actor.role);
