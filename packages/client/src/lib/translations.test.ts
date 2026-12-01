import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LOCALES = join(import.meta.dir, '../../public/locales');
const load = (language: string): Record<string, string> =>
  JSON.parse(readFileSync(join(LOCALES, language, 'translation.json'), 'utf8'));
const english = load('en-US');
const german = load('de-DE');

const baseKey = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, '');
const variables = (text: string) =>
  [...text.matchAll(/{{\s*(\w+)/g)].map((match) => match[1]).toSorted();

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !name.includes('.test.') ? [readFileSync(path, 'utf8')] : [];
  });
}

describe('translations', () => {
  test('both languages have the same keys', () => {
    expect(Object.keys(german).toSorted()).toEqual(Object.keys(english).toSorted());
  });

  test('both languages use the same placeholders', () => {
    const mismatched = Object.keys(english).filter(
      (key) =>
        german[key] !== undefined &&
        variables(english[key] ?? '').join() !== variables(german[key] ?? '').join(),
    );
    expect(mismatched).toEqual([]);
  });

  test('every literal key in the code exists', () => {
    const known = new Set(Object.keys(english).map(baseKey));
    const used = sources(join(import.meta.dir, '..')).flatMap((source) =>
      [...source.matchAll(/\bt\(\s*'([a-zA-Z][\w-]*(?:\.[\w-]+)+)'/g)].map(
        (match) => match[1] ?? '',
      ),
    );
    expect([...new Set(used)].filter((key) => !known.has(key))).toEqual([]);
  });

  test('no value is empty', () => {
    const empty = [english, german].flatMap((language) =>
      Object.entries(language).flatMap(([key, value]) => (value.trim() ? [] : [key])),
    );
    expect(empty).toEqual([]);
  });
});
