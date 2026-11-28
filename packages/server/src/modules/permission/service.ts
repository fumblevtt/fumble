import {
  Permission,
  ROLE_PERMISSIONS,
  ROLES,
  type RolePermission,
  type RolePermissions,
  resolveRolePermissions,
} from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { db } from '@server/db/client';

// Read on every pointer and element change.
const cache = new Map<string, RolePermissions>();

export abstract class PermissionService {
  static get(roomId: string): RolePermissions {
    const cached = cache.get(roomId);
    if (cached) return cached;
    const rows = db
      .query<{ role: Permission; permission: RolePermission; allowed: 0 | 1 }, { $roomId: string }>(
        `SELECT role, permission, allowed FROM role_permission WHERE room_id = $roomId`,
      )
      .all({ $roomId: roomId });
    const permissions = resolveRolePermissions(
      rows.map((row) => ({ ...row, allowed: row.allowed === 1 })),
    );
    cache.set(roomId, permissions);
    return permissions;
  }

  static set(
    roomId: string,
    permissions: Partial<Record<Permission, Partial<Record<RolePermission, boolean>>>>,
  ): RolePermissions {
    const upsert = db.prepare(
      `INSERT INTO role_permission (room_id, role, permission, allowed)
       VALUES ($roomId, $role, $permission, $allowed)
       ON CONFLICT (room_id, role, permission) DO UPDATE SET allowed = excluded.allowed`,
    );
    db.transaction(() => {
      for (const role of ROLES) {
        if (role === Permission.Gamemaster) continue;
        for (const permission of ROLE_PERMISSIONS) {
          const allowed = permissions[role]?.[permission];
          if (typeof allowed !== 'boolean') continue;
          upsert.run({
            $roomId: roomId,
            $role: role,
            $permission: permission,
            $allowed: allowed ? 1 : 0,
          });
        }
      }
    })();
    cache.delete(roomId);
    return this.get(roomId);
  }

  static can(user: { userId: string; roomId: string }, permission: RolePermission): boolean {
    const role = getCurrentRole(user);
    return role !== null && this.get(user.roomId)[role][permission];
  }

  static clearCache() {
    cache.clear();
  }
}
