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
const { createRecentRollsStore } = await import('./recentRolls');

afterAll(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

const ROOM = 'room-a';

beforeEach(() => storage.clear());

describe('recent rolls', () => {
  test('remembers the newest first without duplicates', () => {
    const { remember } = createRecentRollsStore(ROOM).getState();
    remember('1d20');
    remember('2d6');
    remember('1d20');
    expect(createRecentRollsStore(ROOM).getState().formulas).toEqual(['1d20', '2d6']);
  });

  test('keeps the last six', () => {
    const store = createRecentRollsStore(ROOM);
    for (let sides = 2; sides < 10; sides++) store.getState().remember(`1d${sides}`);
    expect(store.getState().formulas).toEqual(['1d9', '1d8', '1d7', '1d6', '1d5', '1d4']);
  });

  test('forgets a formula', () => {
    const store = createRecentRollsStore(ROOM);
    store.getState().remember('1d20');
    store.getState().forget('1d20');
    expect(store.getState().formulas).toEqual([]);
  });

  test('keeps each room to its own rolls', () => {
    createRecentRollsStore(ROOM).getState().remember('1d20');
    createRecentRollsStore('room-b').getState().remember('3d6');
    expect(createRecentRollsStore(ROOM).getState().formulas).toEqual(['1d20']);
    expect(createRecentRollsStore('room-b').getState().formulas).toEqual(['3d6']);
  });
});
