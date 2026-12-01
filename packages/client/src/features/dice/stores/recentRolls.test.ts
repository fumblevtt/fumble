import { beforeEach, describe, expect, test } from 'bun:test';
import { useRecentRolls } from './recentRolls';

beforeEach(() => useRecentRolls.setState({ formulas: [] }));

describe('recent rolls', () => {
  test('remembers the newest first without duplicates', () => {
    const { remember } = useRecentRolls.getState();
    remember('1d20');
    remember('2d6');
    remember('1d20');
    expect(useRecentRolls.getState().formulas).toEqual(['1d20', '2d6']);
  });

  test('keeps the last six', () => {
    for (let sides = 2; sides < 10; sides++) useRecentRolls.getState().remember(`1d${sides}`);
    expect(useRecentRolls.getState().formulas).toEqual(['1d9', '1d8', '1d7', '1d6', '1d5', '1d4']);
  });

  test('forgets a formula', () => {
    useRecentRolls.getState().remember('1d20');
    useRecentRolls.getState().forget('1d20');
    expect(useRecentRolls.getState().formulas).toEqual([]);
  });
});
