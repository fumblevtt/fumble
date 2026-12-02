import { AccountAuthentication } from '@server/auth';
import { INSTANCE } from '@server/config/instance';
import { EmailAlreadyInUseError, ForbiddenError, ResourceNotFoundError } from '@server/exceptions';
import type { Cookie } from 'elysia';
import Elysia, { status } from 'elysia';
import { randomPKCECodeVerifier, randomState } from 'openid-client';
import type { OAuthErrorCode, OAuthProvider } from './model';
import { OAuthModel } from './model';
import type { ProviderClients } from './service';
import { signInLimiter } from '@server/utils/rateLimit';
import { isSecureRequest } from '@server/utils/request';
import { SETUP_ATTEMPTS, SetupService } from '../setup/service';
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

const pageWithError = (setupClaim: string | undefined, code: OAuthErrorCode) =>
  `${SetupService.holdsClaim(setupClaim) ? '/setup' : '/login'}?error=${code}`;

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
    .post(
      '/auth/oauth/setup',
      ({ body, cookie, request }) => {
        if (signInLimiter.isBlocked(SETUP_ATTEMPTS)) {
          return status(429, 'Too many setup attempts');
        }
        try {
          const token = SetupService.claim(body.setupCode);
          signInLimiter.succeed(SETUP_ATTEMPTS);
          setFlowCookie(cookie.setup_claim, token, FLOW_TTL_SECONDS, isSecureRequest(request));
          return status(204);
        } catch (error) {
          if (error instanceof ForbiddenError) signInLimiter.fail(SETUP_ATTEMPTS);
          throw error;
        }
      },
      { body: OAuthModel.setupClaim, cookie: OAuthModel.setupClaimCookies },
    )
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
          return redirect(pageWithError(cookie.setup_claim.value, 'oauth_failed'));
        }
      },
      { params: OAuthModel.providerParams, cookie: OAuthModel.flowCookies },
    )
    .get(
      '/auth/oauth/:provider/callback',
      async ({ params: { provider }, query, cookie, redirect, request }) => {
        const client = clientFor(provider);
        const secure = isSecureRequest(request);
        const { state, codeVerifier } = takeFlow(cookie, secure);
        const setupClaim = cookie.setup_claim.value;
        setFlowCookie(cookie.setup_claim, '', 0, secure);
        const fail = (code: OAuthErrorCode) => redirect(pageWithError(setupClaim, code));
        if (!query.code || !state || !codeVerifier || query.state !== state) {
          return fail('oauth_failed');
        }

        try {
          const tokens = await client.exchange(new URL(request.url).searchParams, {
            state,
            codeVerifier,
          });
          const identity = await OAuthService.fetchIdentity(provider, tokens);
          const claimsSetup = SetupService.holdsClaim(setupClaim);
          // The hoster's own identity provider already decides who may sign in.
          const mayCreate = claimsSetup || INSTANCE.isSignUpEnabled() || provider === 'oidc';
          const found = await OAuthService.findOrCreateAccount(identity, mayCreate);
          if (!found) return fail('signup_closed');
          const account =
            (claimsSetup && SetupService.promoteClaimant(setupClaim, found.id)) || found;
          const session = await AccountAuthentication.createSession({
            userId: account.id,
            name: account.name,
            role: account.permission,
          });
          AccountAuthentication.setCookies(cookie, session, secure);
          return redirect('/');
        } catch (error) {
          if (error instanceof EmailAlreadyInUseError) return fail('email_in_use');
          console.warn(`Sign-in with ${provider} failed:`, error);
          return fail('oauth_failed');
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
