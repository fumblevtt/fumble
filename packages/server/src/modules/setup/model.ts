import { t } from 'elysia';
import { AccountModel } from '../auth/model';

export namespace SetupModel {
  export const status = t.Object({ required: t.Boolean() });

  export const createAdministrator = t.Composite([
    AccountModel.createModel,
    t.Object({ setupCode: t.String({ maxLength: 200 }) }),
  ]);
}

export type SetupCreateAdministratorModel = typeof SetupModel.createAdministrator.static;
