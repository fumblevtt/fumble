export enum Permission {
  Gamemaster = 'Gamemaster',
  /** Admin, but cannot manage gamemasters. */
  Assistant = 'Assistant',
  Player = 'Player',
  Viewer = 'Viewer',
}

export function isRoomAdmin(role: Permission | string | null | undefined): boolean {
  return role === Permission.Gamemaster || role === Permission.Assistant;
}
