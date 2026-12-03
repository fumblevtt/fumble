import { afterAll, beforeEach, describe, expect, test } from 'bun:test';

const storage = new Map<string, string>();
const localStorage: Storage = {
  get length() {
    return storage.size;
  },
  clear: () => storage.clear(),
  getItem: (key) => storage.get(key) ?? null,
  key: (index) => [...storage.keys()][index] ?? null,
  removeItem: (key) => void storage.delete(key),
  setItem: (key, value) => void storage.set(key, value),
};
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });
Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
const { createRecentRollsStore, isSaved } = await import('./recentRolls');

afterAll(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

const ROOM = 'room-a';

beforeEach(() => storage.clear());

const roll = (formula: string, total: number | null = 7, label = '') => ({ formula, label, total });

describe('recent rolls', () => {
  test('remembers every roll, the newest first', () => {
    const { remember } = createRecentRollsStore(ROOM).getState();
    remember(roll('1d20', 12));
    remember(roll('2d6'));
    remember(roll('1d20', 3));
    expect(createRecentRollsStore(ROOM).getState().rolls).toEqual([
      roll('1d20', 3),
      roll('2d6'),
      roll('1d20', 12),
    ]);
  });

  test('keeps the last hundred', () => {
    const store = createRecentRollsStore(ROOM);
    for (let total = 1; total <= 105; total++) store.getState().remember(roll('1d200', total));
    const totals = store.getState().rolls.map((entry) => entry.total);
    expect(totals).toHaveLength(100);
    expect([totals[0], totals.at(-1)]).toEqual([105, 6]);
  });

  test('forgets one roll and keeps others with the same formula', () => {
    const store = createRecentRollsStore(ROOM);
    store.getState().remember(roll('1d20', 3));
    store.getState().remember(roll('1d20', 3));
    const [newest] = store.getState().rolls;
    if (newest) store.getState().forget(newest);
    expect(store.getState().rolls).toEqual([roll('1d20', 3)]);
  });

  test('changes a saved roll in place, without leaving a duplicate', () => {
    const store = createRecentRollsStore(ROOM);
    const [a, b, c] = ['1d4', '1d6', '1d8'].map((formula) => ({ formula, label: '' }));
    if (!a || !b || !c) throw new Error('missing rolls');
    for (const entry of [a, b, c]) store.getState().pin(entry);
    const fire = { formula: '8d6', label: 'Fireball' };
    store.getState().replaceSaved(b, fire);
    expect(store.getState().saved).toEqual([a, fire, c]);
    store.getState().replaceSaved(fire, c);
    expect(store.getState().saved).toEqual([a, c]);
    store.getState().replaceSaved(a, a);
    expect(store.getState().saved).toEqual([a, c]);
  });

  test('keeps each room to its own rolls', () => {
    createRecentRollsStore(ROOM).getState().remember(roll('1d20'));
    createRecentRollsStore('room-b').getState().remember(roll('3d6'));
    expect(createRecentRollsStore(ROOM).getState().rolls).toEqual([roll('1d20')]);
    expect(createRecentRollsStore('room-b').getState().rolls).toEqual([roll('3d6')]);
  });

  test('pins a roll once per formula and label, and unpins it', () => {
    const store = createRecentRollsStore(ROOM);
    const initiative = { formula: '1d20+2', label: 'Initiative' };
    store.getState().pin(initiative);
    store.getState().pin(initiative);
    store.getState().pin({ formula: '1d20+2', label: '' });
    expect(store.getState().saved).toEqual([initiative, { formula: '1d20+2', label: '' }]);
    store.getState().unpin(initiative);
    expect(store.getState().saved).toEqual([{ formula: '1d20+2', label: '' }]);
  });

  test('keeps saved rolls across reloads', () => {
    createRecentRollsStore(ROOM).getState().pin({ formula: '1d100', label: 'Sanity' });
    expect(
      isSaved(createRecentRollsStore(ROOM).getState().saved, { formula: '1d100', label: 'Sanity' }),
    ).toBe(true);
  });

  test('reads formulas saved by the previous version', () => {
    storage.set(
      `RECENT_ROLLS:${ROOM}`,
      JSON.stringify({ state: { formulas: ['2d6', 7, '1d20'] }, version: 0 }),
    );
    expect(createRecentRollsStore(ROOM).getState().rolls).toEqual([
      roll('2d6', null),
      roll('1d20', null),
    ]);
  });
});
