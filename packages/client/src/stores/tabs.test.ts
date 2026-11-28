import { afterAll, expect, test } from 'bun:test';
import { createTabsStore, tabKey } from './tabs';

const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
for (const name of ['sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, name, { configurable: true, value: storage });
}
afterAll(() => {
  for (const name of ['sessionStorage', 'localStorage']) Reflect.deleteProperty(globalThis, name);
});

test('pinned tabs stay left of the others, after the locked one; new tabs open after them', () => {
  const store = createTabsStore('room');
  const state = () => store.getState();
  const keys = () => state().tabs.map(tabKey);
  const isLocked = (tab: { kind: string; id: string }) => tab.id === 'live';
  state().open('scene', 'live', { preview: false });
  state().open('note', 'a', { preview: false });
  state().open('note', 'b', { preview: false });
  state().open('note', 'c', { preview: false });

  state().setPinned('note:c', true);
  state().arrange(isLocked);
  expect(keys()).toEqual(['scene:live', 'note:c', 'note:a', 'note:b']);

  state().activate('note:c');
  state().open('note', 'd', { preview: false });
  expect(keys()).toEqual(['scene:live', 'note:c', 'note:d', 'note:a', 'note:b']);

  state().setPinned('note:b', true);
  state().setPinned('note:c', false);
  state().arrange(isLocked);
  expect(keys()).toEqual(['scene:live', 'note:b', 'note:c', 'note:d', 'note:a']);
});

test('activating another scene puts it in the locked tab of the one before, once', () => {
  const store = createTabsStore('room');
  const state = () => store.getState();
  const keys = () => state().tabs.map(tabKey);
  state().open('scene', 'live', { preview: false });
  state().open('note', 'a', { preview: false });
  state().open('scene', 'next', { preview: false });

  expect(state().swapScene('live', 'next')).toBe(false);
  expect(keys()).toEqual(['scene:next', 'note:a']);
  expect(state().activeKey).toBe('scene:next');

  state().activate('scene:next');
  expect(state().swapScene('next', 'other')).toBe(true);
  expect(keys()).toEqual(['scene:other', 'note:a']);
  expect(state().activeKey).toBe('scene:other');
});
