import type { OAuthProviderDefinition, TokenAuthMethod } from './shared';
import { discoveredClient, parseIdTokenClaims } from './shared';

const DEFAULT_SCOPES = ['openid', 'email', 'profile'];

const tokenAuthMethod = (value: string | undefined): TokenAuthMethod =>
  value === 'client_secret_post' ? 'client_secret_post' : 'client_secret_basic';

export const oidc: OAuthProviderDefinition = {
  client: (env, redirectURI) => {
    const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET } = env;
    if (!OIDC_ISSUER || !OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET) return undefined;
    return discoveredClient(OIDC_ISSUER, {
      name: env.OIDC_NAME || 'Single sign-on',
      clientId: OIDC_CLIENT_ID,
      clientSecret: OIDC_CLIENT_SECRET,
      redirectURI,
      scopes: env.OIDC_SCOPES?.split(/\s+/).filter(Boolean) ?? DEFAULT_SCOPES,
      isOpenIdConnect: true,
      tokenAuthMethod: tokenAuthMethod(env.OIDC_TOKEN_AUTH_METHOD),
      fetchUserInfo: true,
    });
  },

  identity: async ({ idTokenClaims, userInfo }) => {
    const idToken = parseIdTokenClaims(idTokenClaims);
    const claims = userInfo ? { ...idToken, ...parseIdTokenClaims(userInfo) } : idToken;
    return {
      subject: idToken.sub,
      email: claims.email_verified ? claims.email : undefined,
      name: claims.name ?? claims.preferred_username,
    };
  },
};
