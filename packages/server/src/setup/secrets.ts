import { STORAGE } from '@server/config/storage';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SECRETS } from './env';

type StoredSecrets = Partial<Record<(typeof SECRETS)[number], string>>;

const SECRETS_FILE = 'secrets.json';

const randomSecret = () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(48))).toString('base64url');

function readStoredSecrets(path: string): StoredSecrets {
  if (!existsSync(path)) return {};
  const stored: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof stored !== 'object' || stored === null) return {};
  return Object.fromEntries(
    SECRETS.flatMap((name) => {
      const value: unknown = Reflect.get(stored, name);
      return typeof value === 'string' ? [[name, value]] : [];
    }),
  );
}

/** Kept in the storage root: new secrets on every start would sign everyone out. */
export function ensureSecrets() {
  const missing = SECRETS.filter((name) => !process.env[name]);
  if (missing.length === 0) return;

  const root = STORAGE.getRootDir();
  const path = join(root, SECRETS_FILE);
  const stored = readStoredSecrets(path);

  const generated = missing.filter((name) => !stored[name]);
  for (const name of missing) {
    const value = stored[name] ?? randomSecret();
    stored[name] = value;
    process.env[name] = value;
  }
  if (generated.length === 0) return;

  mkdirSync(root, { recursive: true });
  writeFileSync(path, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
  console.log(`Generated token secrets in ${path}`);
}
