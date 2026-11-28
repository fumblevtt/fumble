import type { OAuthProviderDefinition } from './shared';
import { discoveredClient, parseIdTokenClaims } from './shared';

export const microsoft: OAuthProviderDefinition = {
  client: ({ MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, MICROSOFT_TENANT }, redirectURI) => {
    if (!MICROSOFT_CLIENT_ID || !MICROSOFT_CLIENT_SECRET) return undefined;
    return discoveredClient(
      `https://login.microsoftonline.com/${MICROSOFT_TENANT || 'common'}/v2.0`,
      {
        clientId: MICROSOFT_CLIENT_ID,
        clientSecret: MICROSOFT_CLIENT_SECRET,
        name: 'Microsoft',
        redirectURI,
        scopes: ['openid', 'email', 'profile'],
        isOpenIdConnect: true,
      },
    );
  },

  identity: async ({ idTokenClaims }) => {
    const claims = parseIdTokenClaims(idTokenClaims);
    return {
      subject: claims.sub,
      email: claims.email ?? claims.preferred_username,
      name: claims.name,
    };
  },
};
