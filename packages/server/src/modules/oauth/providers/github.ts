import { UnauthorizedError } from '@server/exceptions';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { Configuration } from 'openid-client';
import type { OAuthProviderDefinition } from './shared';
import { parse, providerClient } from './shared';

const gitHubUser = TypeCompiler.Compile(
  t.Object({
    id: t.Number(),
    login: t.String(),
    name: t.Nullable(t.String()),
  }),
);

const gitHubEmails = TypeCompiler.Compile(
  t.Array(
    t.Object({
      email: t.String(),
      primary: t.Boolean(),
      verified: t.Boolean(),
    }),
  ),
);

async function fetchGitHub(path: string, accessToken: string): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${accessToken}`,
      'user-agent': 'fumblevtt',
    },
  });
  if (!response.ok) throw new UnauthorizedError('GitHub request failed');
  return response.json();
}

export const github: OAuthProviderDefinition = {
  client: ({ GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET }, redirectURI) => {
    if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return undefined;
    const configuration = new Configuration(
      {
        issuer: 'https://github.com',
        authorization_endpoint: 'https://github.com/login/oauth/authorize',
        token_endpoint: 'https://github.com/login/oauth/access_token',
      },
      GITHUB_CLIENT_ID,
      GITHUB_CLIENT_SECRET,
    );
    return providerClient(async () => configuration, {
      clientId: GITHUB_CLIENT_ID,
      clientSecret: GITHUB_CLIENT_SECRET,
      name: 'GitHub',
      redirectURI,
      scopes: ['read:user', 'user:email'],
      isOpenIdConnect: false,
    });
  },

  identity: async ({ accessToken }) => {
    const [user, emails] = await Promise.all([
      fetchGitHub('/user', accessToken).then((value) => parse(gitHubUser, value)),
      fetchGitHub('/user/emails', accessToken).then((value) => parse(gitHubEmails, value)),
    ]);
    return {
      subject: String(user.id),
      email: emails.find((entry) => entry.primary && entry.verified)?.email,
      name: user.name ?? user.login,
    };
  },
};
