import { expect, test } from 'bun:test';
import { createLocalize } from './sheetModule';

const translations = {
  en: { hello: 'Hello {name}', onlyEnglish: 'English' },
  de: { hello: 'Hallo {name}, {missing}' },
};

test('localizes with the base language, English fallback and placeholders', () => {
  const localize = createLocalize(translations, 'de-DE');
  expect(localize('hello', { name: 'Ada' })).toBe('Hallo Ada, {missing}');
  expect(localize('onlyEnglish')).toBe('English');
  expect(localize('unknown')).toBe('unknown');
  expect(createLocalize(translations, 'fr-FR')('hello', { name: 1 })).toBe('Hello 1');
});
