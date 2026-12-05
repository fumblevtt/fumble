import { mutationKeys } from '@client/api/mutationKeys';
import {
  isRoomAdmin,
  Permission,
  ROLE_PERMISSION_DEFAULTS,
  RolePermission,
  type RolePermissions,
} from '@fumblevtt/shared';
import { queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import i18n from '@client/lib/i18n';
import { queryClient } from '@client/lib/queryClient';
import { useCallback } from 'react';
import { roomApi, type RoomScope } from './room/roomApi';
import { usePlayerProfile } from './player/useProfile';
import { queryKeys } from './queryKeys';

const rolePermissionsQuery = (roomId: string, scope: RoomScope = 'player') =>
  queryOptions({
    queryKey: queryKeys.room(roomId).permissions,
    queryFn: async () => {
      const response = await roomApi(roomId, scope).permissions.get();
      if (response.error) throw new Error(i18n.t('api.permissions.loadFailed'));
      return response.data as RolePermissions;
    },
  });

export function useRolePermissions(roomId: string, scope?: RoomScope) {
  return useQuery(rolePermissionsQuery(roomId, scope));
}

/** UI-only check of the user's role permissions; defaults apply until loaded. */
export function useCan(roomId: string) {
  const { data: me } = usePlayerProfile(roomId);
  const role = me?.permission as Permission | undefined;
  // Selecting only the own role keeps changes to other roles from re-rendering the board.
  const { data: own } = useQuery({
    ...rolePermissionsQuery(roomId),
    select: (permissions: RolePermissions) => (role ? permissions[role] : undefined),
  });
  return useCallback(
    (permission: RolePermission) =>
      role ? (own ?? ROLE_PERMISSION_DEFAULTS[role])[permission] : false,
    [role, own],
  );
}

/** Whether the user may change another user's alias, portrait and color, or their own. */
export function useCanChangeUser(roomId: string) {
  const { data: me } = usePlayerProfile(roomId);
  const can = useCan(roomId);
  return (user: { id: string; permission: Permission }) => {
    if (!me) return false;
    if (user.id === me.id) return can(RolePermission.ManageSettings);
    return (
      can(RolePermission.ManageUsers) &&
      (user.permission !== Permission.Gamemaster || me.permission === Permission.Gamemaster)
    );
  };
}

export function useIsRoomAdmin(roomId: string) {
  const { data: me } = usePlayerProfile(roomId);
  return isRoomAdmin(me?.permission);
}

type PermissionsChange = Partial<Record<Permission, Partial<Record<RolePermission, boolean>>>>;

export function useSetRolePermissions(roomId: string, scope: RoomScope = 'player') {
  const { queryKey } = rolePermissionsQuery(roomId, scope);
  return useMutation({
    mutationKey: mutationKeys.room(roomId).permissions,
    mutationFn: async (change: PermissionsChange) => {
      const response = await roomApi(roomId, scope).permissions.put(change);
      if (response.error) throw new Error(i18n.t('api.permissions.saveFailed'));
      return response.data as RolePermissions;
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (current) => {
        const base = current ?? ROLE_PERMISSION_DEFAULTS;
        const next = { ...base };
        for (const [role, permissions] of Object.entries(change) as [Permission, object][]) {
          next[role] = { ...base[role], ...permissions };
        }
        return next;
      });
      return { previous };
    },
    onError: (_error, _change, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
    },
    onSuccess: (permissions) => queryClient.setQueryData(queryKey, permissions),
  });
}
