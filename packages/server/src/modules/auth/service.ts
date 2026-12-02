import { AccountPermission } from '@fumblevtt/shared';
import {
  EmailAlreadyInUseError,
  PasswordMismatchError,
  UnauthorizedError,
} from '@server/exceptions';
import { InternalServerError } from '@server/exceptions/InternalServerError';
import type { AccountCreateModel, AccountUpdateModel } from './model';
import { AccountModel, normalizeEmail } from './model';
import { db } from '@server/db/client';

// Verified against for unknown emails, so sign-in timing does not reveal which emails exist.
const unknownAccountHash = Bun.password.hash(crypto.randomUUID());

export abstract class AccountService {
  /** By the account as stored: the role in a token is stale after a demotion. */
  static isAdministrator(id: string) {
    return !!db
      .query(`SELECT 1 FROM accounts WHERE id = $id AND permission = $permission`)
      .get({ $id: id, $permission: AccountPermission.Admin });
  }

  static getEntity(id: string) {
    return db
      .query<AccountModel.Entity, { $id: string }>(`SELECT * FROM accounts WHERE id = $id`)
      .get({ $id: id });
  }

  static get(id: string) {
    const entity = this.getEntity(id);
    return entity ? AccountModel.fromEntity(entity) : null;
  }

  static getOrFail(id: string) {
    const account = this.get(id);
    if (!account) throw new UnauthorizedError();
    return account;
  }

  /** Accounts made by signing in with a provider have no password anyone knows. */
  static hasPassword(id: string) {
    return !db.query(`SELECT 1 FROM account_identity WHERE account_id = $id`).get({ $id: id });
  }

  static async create({ name, email, password, confirmPassword }: AccountCreateModel) {
    if (password !== confirmPassword) throw new PasswordMismatchError();
    const user = this.insert({ name, email, passwordHash: await Bun.password.hash(password) });
    return AccountModel.fromEntity(user);
  }

  static insert({
    name,
    email: rawEmail,
    passwordHash,
    permission = AccountPermission.User,
  }: {
    name: string;
    email: string;
    passwordHash: string;
    permission?: AccountPermission;
  }) {
    const email = normalizeEmail(rawEmail);

    const exists = db
      .query<number, { $email: string }>(`SELECT 1 FROM accounts WHERE lower(email) = $email`)
      .get({ $email: email });
    if (exists) throw new EmailAlreadyInUseError();

    const user = db
      .query<
        AccountModel.Entity,
        {
          $id: string;
          $name: string;
          $email: string;
          $password: string;
          $permission: string;
        }
      >(
        `INSERT INTO accounts (id, name, email, password, permission) VALUES ($id, $name, $email, $password, $permission) RETURNING *`,
      )
      .get({
        $id: crypto.randomUUID(),
        $name: name.trim(),
        $email: email,
        $password: passwordHash,
        $permission: permission,
      });

    if (!user) throw new InternalServerError();

    return user;
  }

  static async update(
    id: string,
    { name, email: rawEmail, password, confirmPassword, currentPassword }: AccountUpdateModel,
  ) {
    if (password != null && password !== confirmPassword) throw new PasswordMismatchError();

    const entity = this.getEntity(id);
    if (!entity) throw new UnauthorizedError();

    const email = rawEmail === undefined ? undefined : normalizeEmail(rawEmail);
    const changesEmail = email != null && email !== normalizeEmail(entity.email);
    const changesCredentials = password != null || changesEmail;
    if (changesCredentials) {
      const isCurrent =
        currentPassword != null && (await Bun.password.verify(currentPassword, entity.password));
      if (!isCurrent) throw new UnauthorizedError('Wrong current password');
    }
    // A taken email is silently kept unchanged, so this cannot be used to probe for accounts.
    const emailTaken =
      changesEmail &&
      !!db
        .query(`SELECT 1 FROM accounts WHERE lower(email) = $email AND id != $id`)
        .get({ $email: email, $id: id });

    const hashedPassword = password ? await Bun.password.hash(password) : entity.password;
    db.query(
      `UPDATE accounts SET name = $name, email = $email, password = $password, updated_at = unixepoch('subsec') WHERE id = $id`,
    ).run({
      $id: id,
      $name: name?.trim() ?? entity.name,
      $email: email && !emailTaken ? email : entity.email,
      $password: hashedPassword,
    });

    return password != null;
  }

  static async verifyCredentials({ email, password }: { email: string; password: string }) {
    const dbUser = db
      .query<AccountModel.Entity, { $email: string }>(
        `SELECT * FROM accounts WHERE lower(email) = $email`,
      )
      .get({ $email: normalizeEmail(email) });
    if (!dbUser) {
      await Bun.password.verify(password, await unknownAccountHash);
      return null;
    }

    return (await Bun.password.verify(password, dbUser.password)) ? dbUser : null;
  }
}
