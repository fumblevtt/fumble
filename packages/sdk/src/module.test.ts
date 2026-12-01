import { expect, test } from 'bun:test';
import { characterFileModule, defineSheetModule } from './module';

const sheet = defineSheetModule({
  parse: (raw) => ({ hp: typeof raw === 'object' && raw && 'hp' in raw ? Number(raw.hp) : 10 }),
  createData: () => ({ hp: 10 }),
  getName: () => '',
  Sheet: () => null,
  importCharacter: (content) =>
    typeof content === 'object' && content && 'roll20' in content ? { hp: 3 } : null,
});

test('a native export round-trips and names its module', () => {
  const file = sheet.exportCharacter('hero', { hp: 7 });
  expect(characterFileModule(file)).toBe('hero');
  expect(sheet.importCharacter(JSON.parse(JSON.stringify(file)))).toEqual({ hp: 7 });
});

test('a foreign file goes to the sheet, and an unknown one is refused', () => {
  expect(characterFileModule({ roll20: true })).toBeNull();
  expect(sheet.importCharacter({ roll20: true })).toEqual({ hp: 3 });
  expect(sheet.importCharacter({ other: true })).toBeNull();
});
