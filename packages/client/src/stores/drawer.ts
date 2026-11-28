import { type DrawerSide, getSidePanels, type SidePanel } from '@client/lib/sidePanels';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type { DrawerSide };

export const isPanelShown = (
  state: Pick<DrawerState, 'leftActive' | 'rightActive' | 'leftOpen' | 'rightOpen'>,
  panel: string,
) =>
  (state.leftOpen && state.leftActive === panel) ||
  (state.rightOpen && state.rightActive === panel);

export function panelsIn(
  state: Pick<DrawerState, 'leftPanels' | 'rightPanels'>,
  side: DrawerSide,
  registered: readonly Pick<SidePanel, 'id' | 'side'>[],
): string[] {
  const arranged = new Set([...state.leftPanels, ...state.rightPanels]);
  return [
    ...(side === 'left' ? state.leftPanels : state.rightPanels),
    ...registered.flatMap((panel) =>
      panel.side === side && !arranged.has(panel.id) ? [panel.id] : [],
    ),
  ];
}

type DrawerState = {
  leftPanels: string[];
  rightPanels: string[];
  leftActive: string | null;
  rightActive: string | null;
  leftOpen: boolean;
  rightOpen: boolean;
  toggle: (side: DrawerSide, panel: string) => void;
  setOpen: (side: DrawerSide, open: boolean) => void;
  zenRestore: { leftOpen: boolean; rightOpen: boolean } | null;
  setZenMode: (enabled: boolean) => void;
  movePanel: (panel: string, side: DrawerSide, beforePanel?: string) => void;
  width: number | null;
  rightWidth: number | null;
  setWidth: (side: DrawerSide, width: number | null) => void;
  chatInputHeight: number | null;
  setChatInputHeight: (height: number) => void;
  sectionWeights: Record<string, number>;
  setSectionWeights: (weights: Record<string, number>) => void;
};

type PersistedDrawerState = Pick<
  DrawerState,
  | 'leftPanels'
  | 'rightPanels'
  | 'leftActive'
  | 'rightActive'
  | 'leftOpen'
  | 'rightOpen'
  | 'width'
  | 'rightWidth'
  | 'chatInputHeight'
  | 'sectionWeights'
>;

export const useDrawerStore = create<DrawerState>()(
  persist(
    (set) => ({
      leftPanels: [],
      rightPanels: [],
      leftActive: null,
      rightActive: null,
      leftOpen: false,
      rightOpen: false,
      toggle: (side, panel) =>
        set((state) => {
          const active = side === 'left' ? state.leftActive : state.rightActive;
          const open = side === 'left' ? state.leftOpen : state.rightOpen;
          return side === 'left'
            ? { leftActive: panel, leftOpen: active !== panel || !open }
            : { rightActive: panel, rightOpen: active !== panel || !open };
        }),
      setOpen: (side, open) => set(side === 'left' ? { leftOpen: open } : { rightOpen: open }),
      zenRestore: null,
      setZenMode: (enabled) =>
        set((state) => {
          const restore = state.zenRestore;
          if (enabled) {
            if (restore) return state;
            return {
              zenRestore: { leftOpen: state.leftOpen, rightOpen: state.rightOpen },
              leftOpen: false,
              rightOpen: false,
            };
          }
          if (!restore) return state;
          return {
            zenRestore: null,
            leftOpen: state.leftOpen || restore.leftOpen,
            rightOpen: state.rightOpen || restore.rightOpen,
          };
        }),
      movePanel: (panel, side, beforePanel) =>
        set((state) => {
          const registered = getSidePanels();
          const sides = {
            left: panelsIn(state, 'left', registered),
            right: panelsIn(state, 'right', registered),
          };
          const source = sides.left.includes(panel)
            ? 'left'
            : sides.right.includes(panel)
              ? 'right'
              : null;
          if (!source || beforePanel === panel) return state;

          const panelsOf = (of: DrawerSide) => sides[of];
          const target = panelsOf(side).filter((item) => item !== panel);
          const insertionIndex = beforePanel ? target.indexOf(beforePanel) : -1;
          target.splice(insertionIndex < 0 ? target.length : insertionIndex, 0, panel);
          if (source === side) {
            if (target.every((item, index) => item === panelsOf(side)[index])) return state;
            // Both sides are saved, so new panels keep their place in the other one.
            return side === 'left'
              ? { leftPanels: target, rightPanels: sides.right }
              : { leftPanels: sides.left, rightPanels: target };
          }

          const rest = panelsOf(source).filter((item) => item !== panel);
          const sourceActive = source === 'left' ? state.leftActive : state.rightActive;
          const sourceOpen = source === 'left' ? state.leftOpen : state.rightOpen;
          const moved = { panels: target, active: panel, open: true };
          const remaining = {
            panels: rest,
            active: sourceActive === panel ? (rest[0] ?? null) : sourceActive,
            open: sourceOpen && rest.length > 0,
          };
          const [left, right] = side === 'left' ? [moved, remaining] : [remaining, moved];
          return {
            leftPanels: left.panels,
            leftActive: left.active,
            leftOpen: left.open,
            rightPanels: right.panels,
            rightActive: right.active,
            rightOpen: right.open,
          };
        }),
      width: null,
      rightWidth: null,
      setWidth: (side, width) => set(side === 'left' ? { width } : { rightWidth: width }),
      chatInputHeight: null,
      setChatInputHeight: (chatInputHeight) => set({ chatInputHeight }),
      sectionWeights: {},
      setSectionWeights: (sectionWeights) => set({ sectionWeights }),
    }),
    {
      name: 'SCENES_DRAWER',
      version: 3,
      partialize: (state) => ({
        leftPanels: state.leftPanels,
        rightPanels: state.rightPanels,
        leftActive: state.leftActive,
        rightActive: state.rightActive,
        leftOpen: state.leftOpen,
        rightOpen: state.rightOpen,
        width: state.width,
        rightWidth: state.rightWidth,
        chatInputHeight: state.chatInputHeight,
        sectionWeights: state.sectionWeights,
      }),
      migrate: (persisted, version) => {
        // Panels new since version 2 join their sidebar by themselves, see panelsIn.
        if (version >= 2) return persisted as PersistedDrawerState;
        const previous = (persisted ?? {}) as {
          active?: string | null;
          last?: string;
          open?: boolean;
          width?: number | null;
        };
        const active = previous.active ?? (previous.open ? 'scenes' : null);
        return {
          leftPanels: [],
          rightPanels: [],
          leftActive: active ?? previous.last ?? null,
          rightActive: null,
          leftOpen: active !== null,
          rightOpen: false,
          width: previous.width ?? null,
          rightWidth: null,
          chatInputHeight: null,
          sectionWeights: {},
        };
      },
    },
  ),
);

type NoteViewState = {
  mode: 'source' | 'preview';
  setMode: (mode: 'source' | 'preview') => void;
  readableLineLength: boolean;
  setReadableLineLength: (readable: boolean) => void;
};

export const useNoteViewStore = create<NoteViewState>()(
  persist(
    (set) => ({
      mode: 'source',
      setMode: (mode) => set({ mode }),
      readableLineLength: false,
      setReadableLineLength: (readableLineLength) => set({ readableLineLength }),
    }),
    { name: 'NOTE_VIEW' },
  ),
);
