import { AccountPermission } from '@fumblevtt/shared';
import { t } from 'elysia';

const email = t.String({ format: 'email', maxLength: 254 });
const name = t.String({ minLength: 1, maxLength: 100 });

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export namespace AccountModel {
  export type Entity = {
    id: string;
    name: string;
    email: string;
    password: string;
    permission: AccountPermission;
    created_at: Date;
    updated_at: Date;
  };

  export const model = t.Object({
    id: t.String(),
    name: t.String(),
    email: t.String(),
    permission: t.Enum(AccountPermission),
  });

  export const loginModel = t.Object({
    email: t.String({ maxLength: 254 }),
    password: t.String(),
  });

  export const createModel = t.Object({
    name,
    email,
    password: t.String(),
    confirmPassword: t.String(),
  });

  export const updateModel = t.Object({
    name: t.Optional(name),
    email: t.Optional(email),
    password: t.Optional(t.String()),
    confirmPassword: t.Optional(t.String()),
    currentPassword: t.Optional(t.String()),
  });

  export function fromEntity(dbModel: Entity): AccountDTO {
    return {
      id: dbModel.id,
      name: dbModel.name,
      email: dbModel.email,
      permission: dbModel.permission,
    };
  }
}

export type AccountDTO = typeof AccountModel.model.static;

export type AccountCreateModel = typeof AccountModel.createModel.static;
export type AccountUpdateModel = typeof AccountModel.updateModel.static;
