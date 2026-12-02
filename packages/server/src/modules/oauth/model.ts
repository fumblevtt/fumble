import { t } from 'elysia';

const provider = t.Union([
  t.Literal('google'),
  t.Literal('github'),
  t.Literal('microsoft'),
  t.Literal('oidc'),
]);

export type OAuthProvider = typeof provider.static;

export const OAUTH_PROVIDERS: OAuthProvider[] = ['google', 'github', 'microsoft', 'oidc'];

export type OAuthIdentity = {
  provider: OAuthProvider;
  subject: string;
  email: string;
  name: string;
};

export type OAuthErrorCode = 'email_in_use' | 'oauth_failed' | 'signup_closed';

export type SignInProvider = { id: OAuthProvider; name: string };

export namespace OAuthModel {
  export const providerParams = t.Object({
    provider,
  });

  export const flowCookies = t.Cookie({
    oauth_state: t.Optional(t.String()),
    oauth_code_verifier: t.Optional(t.String()),
    setup_claim: t.Optional(t.String()),
  });

  export const setupClaimCookies = t.Cookie({
    setup_claim: t.Optional(t.String()),
  });

  export const setupClaim = t.Object({ setupCode: t.String({ maxLength: 200 }) });

  export const callbackCookies = t.Cookie({
    account_access_token: t.Optional(t.String()),
    account_refresh_token: t.Optional(t.String()),
    oauth_state: t.Optional(t.String()),
    oauth_code_verifier: t.Optional(t.String()),
    setup_claim: t.Optional(t.String()),
  });

  export const callbackQuery = t.Object({
    code: t.Optional(t.String()),
    state: t.Optional(t.String()),
  });

  export const email = t.String({ format: 'email', maxLength: 254 });
}
