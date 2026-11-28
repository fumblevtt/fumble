import { Permission } from './roles';

export enum RolePermission {
  ShowPointer = 'showPointer',
  Ping = 'ping',
  Draw = 'draw',
  NavigateScenes = 'navigateScenes',
  CreateCharacters = 'createCharacters',
  Chat = 'chat',
  RollDice = 'rollDice',
  ManageUsers = 'manageUsers',
  /** Their own alias, color and image; language and theme are always theirs to change. */
  ManageSettings = 'manageSettings',
}

export const ROLES = [
  Permission.Gamemaster,
  Permission.Assistant,
  Permission.Player,
  Permission.Viewer,
] as const;

export const ROLE_PERMISSIONS = [
  RolePermission.ManageUsers,
  RolePermission.NavigateScenes,
  RolePermission.CreateCharacters,
  RolePermission.Chat,
  RolePermission.RollDice,
  RolePermission.Draw,
  RolePermission.ManageSettings,
  RolePermission.Ping,
  RolePermission.ShowPointer,
] as const;

export type RolePermissions = Record<Permission, Record<RolePermission, boolean>>;

export const ROLE_PERMISSION_DEFAULTS: RolePermissions = {
  [Permission.Gamemaster]: {
    [RolePermission.ShowPointer]: true,
    [RolePermission.Ping]: true,
    [RolePermission.Draw]: true,
    [RolePermission.ManageSettings]: true,
    [RolePermission.NavigateScenes]: true,
    [RolePermission.ManageUsers]: true,
    [RolePermission.CreateCharacters]: true,
    [RolePermission.Chat]: true,
    [RolePermission.RollDice]: true,
  },
  [Permission.Assistant]: {
    [RolePermission.ShowPointer]: true,
    [RolePermission.Ping]: true,
    [RolePermission.Draw]: true,
    [RolePermission.ManageSettings]: true,
    [RolePermission.NavigateScenes]: true,
    [RolePermission.ManageUsers]: true,
    [RolePermission.CreateCharacters]: true,
    [RolePermission.Chat]: true,
    [RolePermission.RollDice]: true,
  },
  [Permission.Player]: {
    [RolePermission.ShowPointer]: true,
    [RolePermission.Ping]: true,
    [RolePermission.Draw]: true,
    [RolePermission.ManageSettings]: true,
    [RolePermission.NavigateScenes]: false,
    [RolePermission.ManageUsers]: false,
    [RolePermission.CreateCharacters]: true,
    [RolePermission.Chat]: true,
    [RolePermission.RollDice]: true,
  },
  [Permission.Viewer]: {
    [RolePermission.ShowPointer]: false,
    [RolePermission.Ping]: false,
    [RolePermission.Draw]: false,
    [RolePermission.ManageSettings]: false,
    [RolePermission.NavigateScenes]: false,
    [RolePermission.ManageUsers]: false,
    [RolePermission.CreateCharacters]: false,
    [RolePermission.Chat]: false,
    [RolePermission.RollDice]: false,
  },
};

export function resolveRolePermissions(
  set: readonly { role: Permission; permission: RolePermission; allowed: boolean }[],
): RolePermissions {
  const resolved = Object.fromEntries(
    ROLES.map((role) => [role, { ...ROLE_PERMISSION_DEFAULTS[role] }]),
  ) as RolePermissions;
  for (const { role, permission, allowed } of set) {
    if (role !== Permission.Gamemaster && role in resolved && permission in resolved[role]) {
      resolved[role][permission] = allowed;
    }
  }
  return resolved;
}
