import { AccountAuthentication } from '@server/auth';
import { INSTANCE } from '@server/config/instance';
import { EmailAlreadyInUseError, ResourceNotFoundError } from '@server/exceptions';
import type { Cookie } from 'elysia';
import Elysia from 'elysia';
import { randomPKCECodeVerifier, randomState } from 'openid-client';
import type { OAuthErrorCode, OAuthProvider } from './model';
import { OAuthModel } from './model';
import type { ProviderClients } from './service';
import { isSecureRequest } from '@server/utils/request';
import { OAuthService, providerClients } from './service';

export * from './model';
export * from './service';

const FLOW_COOKIE_PATH = '/api/auth/oauth';
const FLOW_TTL_SECONDS = 10 * 60;

type FlowCookies = {
  oauth_state: Cookie<string | undefined>;
  oauth_code_verifier: Cookie<string | undefined>;
};

/** Lax, since the provider sends the user back with a cross-site navigation. */
const setFlowCookie = (
  cookie: Cookie<string | undefined>,
  value: string,
  maxAge: number,
  secure: boolean,
) =>
  cookie.set({
    value,
    maxAge,
    httpOnly: true,
    path: FLOW_COOKIE_PATH,
    sameSite: 'lax',
    secure,
  });

const takeFlow = (cookie: FlowCookies, secure: boolean) => {
  const flow = { state: cookie.oauth_state.value, codeVerifier: cookie.oauth_code_verifier.value };
  setFlowCookie(cookie.oauth_state, '', 0, secure);
  setFlowCookie(cookie.oauth_code_verifier, '', 0, secure);
  return flow;
};

const loginWithError = (code: OAuthErrorCode) => `/login?error=${code}`;

export function createOAuthController(clients: ProviderClients) {
  const signInProviders = OAuthService.signInProviders(clients);
  const clientFor = (provider: OAuthProvider) => {
    const client = clients[provider];
    if (!client) throw new ResourceNotFoundError('Unknown sign-in provider');
    return client;
  };

  return new Elysia()
    .get('/auth/options', () => ({
      signUpEnabled: INSTANCE.isSignUpEnabled(),
      providers: signInProviders,
    }))
    .get(
      '/auth/oauth/:provider',
      async ({ params: { provider }, cookie, redirect, request }) => {
        const client = clientFor(provider);
        const flow = { state: randomState(), codeVerifier: randomPKCECodeVerifier() };
        try {
          const url = await client.authorizationURL(flow);
          const secure = isSecureRequest(request);
          setFlowCookie(cookie.oauth_state, flow.state, FLOW_TTL_SECONDS, secure);
          setFlowCookie(cookie.oauth_code_verifier, flow.codeVerifier, FLOW_TTL_SECONDS, secure);
          return redirect(url.href);
        } catch (error) {
          console.warn(`Sign-in with ${provider} could not start:`, error);
          return redirect(loginWithError('oauth_failed'));
        }
      },
      { params: OAuthModel.providerParams, cookie: OAuthModel.flowCookies },
    )
    .get(
      '/auth/oauth/:provider/callback',
      async ({ params: { provider }, query, cookie, redirect, request }) => {
        const client = clientFor(provider);
        const { state, codeVerifier } = takeFlow(cookie, isSecureRequest(request));
        if (!query.code || !state || !codeVerifier || query.state !== state) {
          return redirect(loginWithError('oauth_failed'));
        }

        try {
          const tokens = await client.exchange(new URL(request.url).searchParams, {
            state,
            codeVerifier,
          });
          const identity = await OAuthService.fetchIdentity(provider, tokens);
          // The hoster's own identity provider already decides who may sign in.
          const mayCreate = INSTANCE.isSignUpEnabled() || provider === 'oidc';
          const account = await OAuthService.findOrCreateAccount(identity, mayCreate);
          if (!account) return redirect(loginWithError('signup_closed'));
          const session = await AccountAuthentication.createSession({
            userId: account.id,
            name: account.name,
            role: account.permission,
          });
          AccountAuthentication.setCookies(cookie, session, isSecureRequest(request));
          return redirect('/');
        } catch (error) {
          if (error instanceof EmailAlreadyInUseError)
            return redirect(loginWithError('email_in_use'));
          console.warn(`Sign-in with ${provider} failed:`, error);
          return redirect(loginWithError('oauth_failed'));
        }
      },
      {
        params: OAuthModel.providerParams,
        query: OAuthModel.callbackQuery,
        cookie: OAuthModel.callbackCookies,
      },
    );
}

export const OAuthController = createOAuthController(providerClients(process.env));
