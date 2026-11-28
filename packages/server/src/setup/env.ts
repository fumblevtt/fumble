import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';

const schema = t.Object(
  {
    PORT: t.Number(),
    STORAGE_ROOT: t.String(),
    ACCOUNT_ACCESS_JWT_SECRET: t.String(),
    ACCOUNT_REFRESH_JWT_SECRET: t.String(),
    PLAYER_ACCESS_JWT_SECRET: t.String(),
    PLAYER_REFRESH_JWT_SECRET: t.String(),
    INVITE_JWT_SECRET: t.String(),
    PUBLIC_URL: t.Optional(t.String({ pattern: '^https?://' })),
  },
  {
    additionalProperties: true,
  },
);

const validator = TypeCompiler.Compile(schema);

export const SECRETS = [
  'ACCOUNT_ACCESS_JWT_SECRET',
  'ACCOUNT_REFRESH_JWT_SECRET',
  'PLAYER_ACCESS_JWT_SECRET',
  'PLAYER_REFRESH_JWT_SECRET',
  'INVITE_JWT_SECRET',
] as const;

const MIN_SECRET_LENGTH = 32;

/** A secret shared by two kinds of tokens would let a token of one kind pass for the other. */
function secretProblems(env: Record<string, string | undefined>): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const name of SECRETS) {
    const value = env[name] ?? '';
    if (value.length < MIN_SECRET_LENGTH || /^<.*>$/.test(value)) {
      problems.push(`${name} must be at least ${MIN_SECRET_LENGTH} random characters`);
    }
    const other = seen.get(value);
    if (other) problems.push(`${name} must differ from ${other}`);
    seen.set(value, name);
  }
  return problems;
}

export function validateEnv() {
  const env = {
    ...process.env,
    PORT: process.env.PORT ? parseInt(process.env.PORT) : undefined,
  };

  if (!validator.Check(env)) {
    const errors = [...validator.Errors(env)]
      .map((e) => `${e.path || '/'} ${e.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${errors}`);
  }

  const hasProviderCredentials = ['GOOGLE', 'GITHUB', 'MICROSOFT', 'OIDC'].some(
    (provider) => process.env[`${provider}_CLIENT_ID`],
  );
  if (hasProviderCredentials && !process.env.PUBLIC_URL) {
    console.warn('Sign-in providers are disabled: set PUBLIC_URL for their callback URLs.');
  }

  const problems = secretProblems(process.env);
  if (problems.length > 0) {
    const message = `Insecure token secrets:\n${problems.join('\n')}`;
    if (process.env.NODE_ENV === 'production') throw new Error(message);
    console.warn(`${message}\n(Allowed outside of production only.)`);
  }
}
