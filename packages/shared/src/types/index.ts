export type UserActions = ['create', string] | ['update', string[]] | ['delete', string];

export enum AccountPermission {
  Admin = 'Administrator',
  User = 'User',
}

export * from './audio';
export * from './roles';
export * from './permissions';
export * from './socket';
export * from './tree';
export * from './users';
export * from './tokens';
