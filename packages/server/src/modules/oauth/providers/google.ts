import type { OAuthProviderDefinition } from './shared';
import { discoveredClient, parseIdTokenClaims } from './shared';

export const google: OAuthProviderDefinition = {
  client: ({ GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET }, redirectURI) => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return undefined;
    return discoveredClient('https://accounts.google.com', {
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      name: 'Google',
      redirectURI,
      scopes: ['openid', 'email', 'profile'],
      isOpenIdConnect: true,
    });
  },

  identity: async ({ idTokenClaims }) => {
    const claims = parseIdTokenClaims(idTokenClaims);
    return {
      subject: claims.sub,
      email: claims.email_verified ? claims.email : undefined,
      name: claims.name,
    };
  },
};
