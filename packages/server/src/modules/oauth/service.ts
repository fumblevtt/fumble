import { db } from '@server/db/client';
import { UnauthorizedError } from '@server/exceptions';
import type { AccountModel } from '@server/modules/auth';
import { AccountService } from '@server/modules/auth';
import { TypeCompiler } from 'elysia/type-system';
import type { OAuthIdentity, OAuthProvider, SignInProvider } from './model';
import { OAUTH_PROVIDERS, OAuthModel } from './model';
import { github } from './providers/github';
import { google } from './providers/google';
import { microsoft } from './providers/microsoft';
import { oidc } from './providers/oidc';
import type {
  Env,
  OAuthProviderDefinition,
  ProviderClient,
  ProviderTokens,
} from './providers/shared';

export type { ProviderClient, ProviderFlow, ProviderTokens } from './providers/shared';

export type ProviderClients = Partial<Record<OAuthProvider, ProviderClient>>;

const PROVIDERS: Record<OAuthProvider, OAuthProviderDefinition> = {
  google,
  github,
  microsoft,
  oidc,
};

const emailFormat = TypeCompiler.Compile(OAuthModel.email);

const callbackURL = (publicURL: string, provider: OAuthProvider) =>
  new URL(`/api/auth/oauth/${provider}/callback`, publicURL).href;

export function providerClients(env: Env): ProviderClients {
  const publicURL = env.PUBLIC_URL;
  if (!publicURL) return {};

  const clients: ProviderClients = {};
  for (const provider of OAUTH_PROVIDERS) {
    const client = PROVIDERS[provider].client(env, callbackURL(publicURL, provider));
    if (client) clients[provider] = client;
  }
  return clients;
}

export abstract class OAuthService {
  static signInProviders(clients: ProviderClients): SignInProvider[] {
    return OAUTH_PROVIDERS.flatMap((id) => {
      const client = clients[id];
      return client ? [{ id, name: client.name }] : [];
    });
  }

  static async fetchIdentity(
    provider: OAuthProvider,
    tokens: ProviderTokens,
  ): Promise<OAuthIdentity> {
    const { subject, email, name } = await PROVIDERS[provider].identity(tokens);

    if (!email || !emailFormat.Check(email)) throw new UnauthorizedError('No verified email');
    const fallbackName = email.split('@')[0] ?? email;
    return { provider, subject, email, name: (name?.trim() || fallbackName).slice(0, 100) };
  }

  static async findOrCreateAccount(identity: OAuthIdentity, mayCreate: boolean) {
    const linked = db
      .query<AccountModel.Entity, { $provider: string; $subject: string }>(
        `SELECT accounts.* FROM account_identity
           JOIN accounts ON accounts.id = account_identity.account_id
           WHERE account_identity.provider = $provider AND account_identity.subject = $subject`,
      )
      .get({ $provider: identity.provider, $subject: identity.subject });
    if (linked) return linked;
    if (!mayCreate) return null;

    const unusablePasswordHash = await Bun.password.hash(crypto.randomUUID());
    return db.transaction(() => {
      const account = AccountService.insert({
        name: identity.name,
        email: identity.email,
        passwordHash: unusablePasswordHash,
      });
      db.query(
        `INSERT INTO account_identity (provider, subject, account_id) VALUES ($provider, $subject, $accountId)`,
      ).run({ $provider: identity.provider, $subject: identity.subject, $accountId: account.id });
      return account;
    })();
  }
}
