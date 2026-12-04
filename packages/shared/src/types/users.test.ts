import { describe, expect, test } from 'bun:test';
import { fullName, otherNames } from './users';

describe('otherNames', () => {
  test.each([
    [{ name: 'Johannes' }, 'Johannes', []],
    [{ name: 'Johannes', alias: 'johannes ' }, 'Johannes', []],
    [{ name: 'Johannes', alias: 'Gimli' }, 'Johannes', ['Johannes']],
    [{ name: 'Gimli' }, 'Johannes', ['Johannes']],
    [{ name: 'Jo', alias: 'Gimli' }, 'Johannes', ['Jo', 'Johannes']],
    [{ name: 'Jo', alias: 'Gimli' }, undefined, ['Jo']],
  ])('%o with the account %s', (user, account, expected) => {
    expect(otherNames(user, account)).toEqual(expected);
  });
});

test('fullName adds the user name only when it differs', () => {
  expect(fullName({ name: 'Johannes', alias: 'Gimli' })).toBe('Gimli (Johannes)');
  expect(fullName({ name: 'Johannes', alias: 'Johannes' })).toBe('Johannes');
});
