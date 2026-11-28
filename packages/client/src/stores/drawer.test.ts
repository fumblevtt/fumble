import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';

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
storage.set(
  'SCENES_DRAWER',
  JSON.stringify({ state: { active: 'audio', last: 'audio', width: 320 }, version: 1 }),
);
const { panelsIn, useDrawerStore } = await import('./drawer');
const migratedDrawerState = useDrawerStore.getState();

afterAll(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

const registered = [
  ...['scenes', 'notes', 'tokens', 'audio', 'characters', 'dice'].map((id) => ({
    id,
    side: 'left' as const,
  })),
  { id: 'chat', side: 'right' as const },
];

test('migrates the previous drawer selection and width to the left side', () => {
  expect(migratedDrawerState).toMatchObject({
    leftPanels: [],
    rightPanels: [],
    leftActive: 'audio',
    leftOpen: true,
    width: 320,
    rightWidth: null,
  });
});

test('shows panels new since a saved layout where they start out', async () => {
  storage.set(
    'SCENES_DRAWER',
    JSON.stringify({
      state: {
        leftPanels: ['notes', 'scenes'],
        rightPanels: ['audio', 'tokens'],
        leftActive: 'notes',
        rightActive: null,
        leftOpen: true,
        rightOpen: false,
        width: 300,
        rightWidth: null,
      },
      version: 2,
    }),
  );
  await useDrawerStore.persist.rehydrate();
  const state = useDrawerStore.getState();
  expect(state).toMatchObject({ leftActive: 'notes', rightOpen: false });
  expect(panelsIn(state, 'left', registered)).toEqual(['notes', 'scenes', 'characters', 'dice']);
  expect(panelsIn(state, 'right', registered)).toEqual(['audio', 'tokens', 'chat']);
});

const reset = () => {
  useDrawerStore.setState({
    leftPanels: ['scenes', 'notes', 'tokens', 'audio'],
    rightPanels: [],
    leftActive: 'scenes',
    rightActive: null,
    leftOpen: false,
    rightOpen: false,
    width: null,
    rightWidth: null,
    zenRestore: null,
  });
};

describe('useDrawerStore', () => {
  beforeEach(reset);
  afterEach(reset);

  test('keeps the current panel open when moving another panel', () => {
    const store = useDrawerStore.getState();
    store.toggle('left', 'scenes');
    store.movePanel('audio', 'right');

    expect(useDrawerStore.getState()).toMatchObject({
      leftActive: 'scenes',
      leftOpen: true,
      rightActive: 'audio',
      rightOpen: true,
    });
  });

  test('moves a panel between sides and selects it on the destination', () => {
    const store = useDrawerStore.getState();
    store.toggle('left', 'audio');
    store.movePanel('audio', 'right');

    expect(useDrawerStore.getState()).toMatchObject({
      leftPanels: ['scenes', 'notes', 'tokens'],
      rightPanels: ['audio'],
      leftActive: 'scenes',
      rightActive: 'audio',
      leftOpen: true,
      rightOpen: true,
    });

    useDrawerStore.getState().movePanel('audio', 'left');

    expect(useDrawerStore.getState()).toMatchObject({
      leftPanels: ['scenes', 'notes', 'tokens', 'audio'],
      rightPanels: [],
      leftActive: 'audio',
      rightActive: null,
      leftOpen: true,
      rightOpen: false,
    });
  });

  test('reorders panels within a side and appends when dropped in empty rail space', () => {
    const store = useDrawerStore.getState();
    store.movePanel('audio', 'left', 'scenes');

    expect(useDrawerStore.getState().leftPanels).toEqual(['audio', 'scenes', 'notes', 'tokens']);

    useDrawerStore.getState().movePanel('audio', 'left');

    expect(useDrawerStore.getState().leftPanels).toEqual(['scenes', 'notes', 'tokens', 'audio']);
  });

  test('inserts a panel before the drop target when moving it between sides', () => {
    const store = useDrawerStore.getState();
    store.movePanel('audio', 'right');
    useDrawerStore.getState().movePanel('notes', 'right');
    useDrawerStore.getState().movePanel('tokens', 'right', 'audio');

    expect(useDrawerStore.getState()).toMatchObject({
      leftPanels: ['scenes'],
      rightPanels: ['tokens', 'audio', 'notes'],
    });
  });

  test('zen mode collapses both sidebars and restores those that were open', () => {
    useDrawerStore.setState({ leftOpen: true, rightOpen: false });
    useDrawerStore.getState().setZenMode(true);
    expect(useDrawerStore.getState()).toMatchObject({ leftOpen: false, rightOpen: false });

    // Every board change reports zen mode; only a change of it counts.
    useDrawerStore.getState().setZenMode(true);
    useDrawerStore.getState().setZenMode(false);
    expect(useDrawerStore.getState()).toMatchObject({
      leftOpen: true,
      rightOpen: false,
      zenRestore: null,
    });

    useDrawerStore.getState().setZenMode(false);
    expect(useDrawerStore.getState()).toMatchObject({ leftOpen: true, rightOpen: false });
  });
});
