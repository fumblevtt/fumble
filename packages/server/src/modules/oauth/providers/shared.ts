import { UnauthorizedError } from '@server/exceptions';
import type { TSchema } from 'elysia';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import type { Configuration } from 'openid-client';
import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretBasic,
  ClientSecretPost,
  discovery,
  fetchUserInfo,
} from 'openid-client';

export type Env = Record<string, string | undefined>;

export type ProviderTokens = { accessToken: string; idTokenClaims?: unknown; userInfo?: unknown };

export type ProviderFlow = { state: string; codeVerifier: string };

export type ProviderClient = {
  name: string;
  authorizationURL(flow: ProviderFlow): Promise<URL>;
  exchange(callbackParams: URLSearchParams, flow: ProviderFlow): Promise<ProviderTokens>;
};

export type ProviderIdentity = { subject: string; email?: string; name?: string };

export type OAuthProviderDefinition = {
  client(env: Env, redirectURI: string): ProviderClient | undefined;
  identity(tokens: ProviderTokens): Promise<ProviderIdentity>;
};

export type TokenAuthMethod = 'client_secret_basic' | 'client_secret_post';

export type ClientSettings = {
  name: string;
  clientId: string;
  clientSecret: string;
  redirectURI: string;
  scopes: string[];
  isOpenIdConnect: boolean;
  tokenAuthMethod?: TokenAuthMethod;
  /** For providers that keep claims such as the email out of the ID token. */
  fetchUserInfo?: boolean;
};

export function parse<T extends TSchema>(
  validator: ReturnType<typeof TypeCompiler.Compile<T>>,
  value: unknown,
) {
  if (!validator.Check(value)) throw new UnauthorizedError('Unexpected provider response');
  return value;
}

const idTokenClaims = TypeCompiler.Compile(
  t.Object({
    sub: t.String({ minLength: 1 }),
    email: t.Optional(t.String()),
    email_verified: t.Optional(t.Boolean()),
    preferred_username: t.Optional(t.String()),
    name: t.Optional(t.String()),
  }),
);

export const parseIdTokenClaims = (claims: unknown) => parse(idTokenClaims, claims);

function lazyConfiguration(load: () => Promise<Configuration>) {
  let configuration: Promise<Configuration> | undefined;
  return () => {
    configuration ??= load().catch((error: unknown) => {
      configuration = undefined;
      throw error;
    });
    return configuration;
  };
}

export function providerClient(
  configuration: () => Promise<Configuration>,
  { name, redirectURI, scopes, isOpenIdConnect, fetchUserInfo: withUserInfo }: ClientSettings,
): ProviderClient {
  return {
    name,
    authorizationURL: async ({ state, codeVerifier }) =>
      buildAuthorizationUrl(await configuration(), {
        redirect_uri: redirectURI,
        scope: scopes.join(' '),
        state,
        code_challenge: await calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
      }),
    exchange: async (callbackParams, { state, codeVerifier }) => {
      const config = await configuration();
      const callbackURL = new URL(redirectURI);
      callbackURL.search = callbackParams.toString();
      const tokens = await authorizationCodeGrant(config, callbackURL, {
        expectedState: state,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: isOpenIdConnect,
      });
      const claims = tokens.claims();
      const userInfo =
        withUserInfo && claims && config.serverMetadata().userinfo_endpoint
          ? await fetchUserInfo(config, tokens.access_token, claims.sub)
          : undefined;
      return { accessToken: tokens.access_token, idTokenClaims: claims, userInfo };
    },
  };
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A provider on this machine, such as a local Keycloak or the e2e tests' one, may skip TLS. */
export const isLocalPlainIssuer = (issuer: URL) =>
  issuer.protocol === 'http:' && LOOPBACK_HOSTS.has(issuer.hostname);

export const discoveredClient = (issuer: string, settings: ClientSettings) =>
  providerClient(
    lazyConfiguration(() => {
      const url = new URL(issuer);
      return discovery(
        url,
        settings.clientId,
        undefined,
        settings.tokenAuthMethod === 'client_secret_basic'
          ? ClientSecretBasic(settings.clientSecret)
          : ClientSecretPost(settings.clientSecret),
        isLocalPlainIssuer(url) ? { execute: [allowInsecureRequests] } : undefined,
      );
    }),
    settings,
  );
