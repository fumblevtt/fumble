import type { OAuthErrorCode } from '@fumblevtt/server';

const OAUTH_ERRORS: Record<OAuthErrorCode, string> = {
  email_in_use: 'auth.oauth.emailInUse',
  oauth_failed: 'auth.oauth.failed',
  signup_closed: 'auth.oauth.signUpClosed',
};

const isOAuthErrorCode = (code: string): code is OAuthErrorCode => code in OAUTH_ERRORS;

export const oauthErrorKey = (code: string) =>
  OAUTH_ERRORS[isOAuthErrorCode(code) ? code : 'oauth_failed'];
