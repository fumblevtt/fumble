// The stand-in OpenID provider the e2e server signs in with (see oidc-provider.ts).

export const OIDC_PORT = 8190;
export const OIDC_ISSUER = `http://localhost:${OIDC_PORT}`;
export const OIDC_CLIENT_ID = 'fumble-e2e';
/** Names the user the provider signs in: an `OidcUser` as base64url JSON. */
export const OIDC_USER_COOKIE = 'e2e_oidc_user';

export type OidcUser = { sub: string; email: string; name: string };
