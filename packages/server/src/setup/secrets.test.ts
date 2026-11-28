import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SECRETS } from './env';
import { ensureSecrets } from './secrets';

const original = { ...process.env };
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fumblevtt-secrets-'));
  process.env.STORAGE_ROOT = root;
  for (const name of SECRETS) delete process.env[name];
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  for (const name of [...SECRETS, 'STORAGE_ROOT'] as const) {
    const value = original[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test('generates distinct secrets and stores them', () => {
  ensureSecrets();

  const values = SECRETS.map((name) => process.env[name] ?? '');
  expect(new Set(values).size).toBe(SECRETS.length);
  for (const value of values) expect(value.length).toBeGreaterThanOrEqual(32);
  expect(JSON.parse(readFileSync(join(root, 'secrets.json'), 'utf8'))).toEqual(
    Object.fromEntries(SECRETS.map((name) => [name, process.env[name]])),
  );
});

test('keeps the stored secrets across restarts', () => {
  ensureSecrets();
  const first = SECRETS.map((name) => process.env[name]);
  for (const name of SECRETS) delete process.env[name];

  ensureSecrets();
  expect(SECRETS.map((name) => process.env[name])).toEqual(first);
});

test('leaves secrets from the environment alone and stores nothing', () => {
  for (const name of SECRETS) process.env[name] = `${name}-from-the-environment-0123456789`;
  ensureSecrets();

  expect(process.env.INVITE_JWT_SECRET).toBe('INVITE_JWT_SECRET-from-the-environment-0123456789');
  expect(existsSync(join(root, 'secrets.json'))).toBe(false);
});
