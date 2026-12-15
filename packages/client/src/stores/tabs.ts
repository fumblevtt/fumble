import { useRoomStore } from '@client/components/Room/RoomContext';
import { createStore, type StoreApi, useStore } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export type TabKind = 'scene' | 'note' | 'character';

export type Tab = {
  kind: TabKind;
  id: string;
  /** Replaced by the next item opened as a preview, so browsing the tree does not pile up tabs. */
  preview: boolean;
  pinned?: boolean;
};

export type TabRef = Pick<Tab, 'kind' | 'id'>;

export const tabKey = (tab: TabRef) => `${tab.kind}:${tab.id}`;

const RECENT_LIMIT = 10;

export type TabsState = {
  tabs: Tab[];
  activeKey: string | null;
  /** Opening a note with a single click leaves focus in the tree so its keys keep working. */
  focusKey: string | null;
  /** Closed tabs, the last closed first. */
  recent: TabRef[];

  open: (kind: TabKind, id: string, options?: OpenOptions) => void;
  replaceScene: (sceneId: string) => void;
  /** Puts the scene where the tab of another scene was; returns whether that tab was shown. */
  swapScene: (fromSceneId: string, toSceneId: string) => boolean;
  activate: (key: string, options?: { focus?: boolean }) => void;
  takeFocus: (key: string) => boolean;
  keep: (key: string) => void;
  setPinned: (key: string, pinned: boolean) => void;
  arrange: (isLocked: (tab: Tab) => boolean) => void;
  close: (predicate: (tab: Tab) => boolean) => Tab | null | undefined;
  reorder: (key: string, toIndex: number) => void;
};

export type OpenOptions = {
  preview?: boolean;
  activate?: boolean;
  focus?: boolean;
};

export const getActiveTab = (state: TabsState) =>
  state.tabs.find((tab) => tabKey(tab) === state.activeKey) ?? null;

const windowStorage: StateStorage = {
  getItem: (name) => sessionStorage.getItem(name) ?? localStorage.getItem(name),
  setItem: (name, value) => {
    sessionStorage.setItem(name, value);
    localStorage.setItem(name, value);
  },
  removeItem: (name) => {
    sessionStorage.removeItem(name);
    localStorage.removeItem(name);
  },
};

export const isStandaloneWindow = () => window.location.pathname.includes('/popout/');

export function createTabsStore(roomId: string): StoreApi<TabsState> {
  return createStore<TabsState>()(
    persist(
      (set, get) => ({
        tabs: [],
        activeKey: null,
        focusKey: null,
        recent: [],

        open: (kind, id, { preview = true, activate = true, focus = false } = {}) => {
          const key = tabKey({ kind, id });
          const { tabs, activeKey, recent } = get();
          if (focus) set({ focusKey: key });
          if (recent.some((other) => tabKey(other) === key))
            set({ recent: recent.filter((other) => tabKey(other) !== key) });
          const existing = tabs.find((tab) => tabKey(tab) === key);
          if (existing) {
            set({
              tabs: preview
                ? tabs
                : tabs.map((tab) => (tab === existing ? { ...tab, preview } : tab)),
              activeKey: activate ? key : activeKey,
            });
            return;
          }

          const tab: Tab = { kind, id, preview };
          const replaced = preview
            ? tabs.findIndex((other) => other.preview && (activate || tabKey(other) !== activeKey))
            : -1;
          const next = [...tabs];
          if (replaced >= 0) {
            next[replaced] = tab;
          } else {
            const activeIndex = tabs.findIndex((other) => tabKey(other) === activeKey);
            const firstUnpinned = tabs.findLastIndex((other) => other.pinned) + 1;
            next.splice(
              Math.max(firstUnpinned, activeIndex >= 0 ? activeIndex + 1 : tabs.length),
              0,
              tab,
            );
          }
          set({ tabs: next, activeKey: activate ? key : activeKey });
        },
        replaceScene: (sceneId) => {
          const tab: Tab = { kind: 'scene', id: sceneId, preview: false };
          const { tabs, activeKey } = get();
          const active = tabs.find((other) => tabKey(other) === activeKey);
          const shown = !active || active.kind === 'scene' ? tabKey(tab) : activeKey;
          set({ tabs: [tab, ...tabs.filter((other) => other.kind !== 'scene')], activeKey: shown });
        },
        swapScene: (fromSceneId, toSceneId) => {
          const from = tabKey({ kind: 'scene', id: fromSceneId });
          const to = tabKey({ kind: 'scene', id: toSceneId });
          const { tabs, activeKey } = get();
          if (!tabs.some((tab) => tabKey(tab) === from)) return false;
          set({
            tabs: tabs
              .filter((tab) => tabKey(tab) !== to)
              .map((tab) =>
                tabKey(tab) === from ? { kind: 'scene', id: toSceneId, preview: false } : tab,
              ),
            activeKey: activeKey === from ? to : activeKey,
          });
          return activeKey === from;
        },
        activate: (activeKey, { focus = false } = {}) =>
          set(focus ? { activeKey, focusKey: activeKey } : { activeKey }),
        takeFocus: (key) => {
          if (get().focusKey !== key) return false;
          set({ focusKey: null });
          return true;
        },
        keep: (key) => {
          // Called on every edit, so it only changes something for a preview tab.
          if (!get().tabs.some((tab) => tab.preview && tabKey(tab) === key)) return;
          set((state) => ({
            tabs: state.tabs.map((tab) => (tabKey(tab) === key ? { ...tab, preview: false } : tab)),
          }));
        },
        setPinned: (key, pinned) =>
          set((state) => ({
            tabs: state.tabs.map((tab) =>
              tabKey(tab) === key ? { ...tab, pinned, preview: false } : tab,
            ),
          })),
        arrange: (isLocked) =>
          set((state) => {
            const rank = (tab: Tab) => (isLocked(tab) ? 0 : tab.pinned ? 1 : 2);
            return { tabs: state.tabs.toSorted((a, b) => rank(a) - rank(b)) };
          }),
        close: (predicate) => {
          const { tabs, activeKey, recent } = get();
          const remaining = tabs.filter((tab) => !predicate(tab));
          if (remaining.length === tabs.length) return undefined;
          const closed = tabs.filter((tab) => !remaining.includes(tab));
          const closedKeys = new Set(closed.map(tabKey));
          set({
            recent: [
              ...closed.toReversed().map(({ kind, id }) => ({ kind, id })),
              ...recent.filter((other) => !closedKeys.has(tabKey(other))),
            ].slice(0, RECENT_LIMIT),
          });

          const activeIndex = tabs.findIndex((tab) => tabKey(tab) === activeKey);
          if (remaining.some((tab) => tabKey(tab) === activeKey) || activeIndex < 0) {
            set({ tabs: remaining });
            return undefined;
          }
          const right = tabs.slice(activeIndex + 1).find((tab) => remaining.includes(tab));
          const left = tabs.slice(0, activeIndex).findLast((tab) => remaining.includes(tab));
          const next = right ?? left ?? null;
          set({ tabs: remaining, activeKey: next && tabKey(next) });
          return next;
        },
        reorder: (key, toIndex) =>
          set((state) => {
            const tab = state.tabs.find((other) => tabKey(other) === key);
            if (!tab) return {};
            const next = state.tabs.filter((other) => other !== tab);
            next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, tab);
            return { tabs: next };
          }),
      }),
      {
        name: `TABS:${roomId}`,
        storage: createJSONStorage(() => (isStandaloneWindow() ? sessionStorage : windowStorage)),
        partialize: (state) => ({
          tabs: state.tabs,
          activeKey: state.activeKey,
          recent: state.recent,
        }),
      },
    ),
  );
}

export function useTabsStore(): StoreApi<TabsState> {
  return useRoomStore(createTabsStore);
}

export function useTabs<T>(selector: (state: TabsState) => T): T {
  return useStore(useTabsStore(), selector);
}
