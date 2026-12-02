import { AccountPermission } from '@fumblevtt/shared';
import { db } from '@server/db/client';
import { ConflictError, ForbiddenError, PasswordMismatchError } from '@server/exceptions';
import { getPassphrase } from '@server/utils/passphrase';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AccountModel } from '../auth/model';
import { AccountService } from '../auth/service';
import type { SetupCreateAdministratorModel } from './model';

export const SETUP_ATTEMPTS = 'setup';

const CLAIM_TTL_MS = 10 * 60 * 1000;

let setupCode: string | null = null;
let claim: { token: string; expiresAt: number } | null = null;

const equalsSecret = (input: string, secret: string) => {
  const expected = Buffer.from(secret);
  const actual = Buffer.from(input);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

const matchesSetupCode = (input: string) =>
  setupCode !== null && equalsSecret(input.trim().toLowerCase(), setupCode);

const finish = () => {
  setupCode = null;
  claim = null;
};

export abstract class SetupService {
  static isRequired() {
    return !db
      .query(`SELECT 1 FROM accounts WHERE permission = $permission`)
      .get({ $permission: AccountPermission.Admin });
  }

  /** Only someone with access to the server's console may claim a new instance. */
  static issueCode() {
    setupCode = getPassphrase();
    claim = null;
    return setupCode;
  }

  static claim(code: string) {
    if (!this.isRequired()) throw new ConflictError('The instance is already set up');
    if (!matchesSetupCode(code)) throw new ForbiddenError('Wrong setup code');
    claim = { token: randomBytes(32).toString('base64url'), expiresAt: Date.now() + CLAIM_TTL_MS };
    return claim.token;
  }

  static holdsClaim(token: string | undefined): token is string {
    if (!token || !claim || claim.expiresAt < Date.now() || !this.isRequired()) return false;
    return equalsSecret(token, claim.token);
  }

  static promoteClaimant(token: string, accountId: string) {
    if (!this.holdsClaim(token)) return null;
    db.query(
      `UPDATE accounts SET permission = $permission, updated_at = unixepoch('subsec') WHERE id = $id`,
    ).run({
      $permission: AccountPermission.Admin,
      $id: accountId,
    });
    finish();
    return AccountService.getEntity(accountId) ?? null;
  }

  static async createAdministrator({ setupCode: code, ...account }: SetupCreateAdministratorModel) {
    if (account.password !== account.confirmPassword) throw new PasswordMismatchError();
    const passwordHash = await Bun.password.hash(account.password);

    // Checked after the await, so of two requests at once only one creates an administrator.
    if (!this.isRequired()) throw new ConflictError('The instance is already set up');
    if (!matchesSetupCode(code)) throw new ForbiddenError('Wrong setup code');

    const entity = AccountService.insert({
      name: account.name,
      email: account.email,
      passwordHash,
      permission: AccountPermission.Admin,
    });
    finish();
    return AccountModel.fromEntity(entity);
  }
}
