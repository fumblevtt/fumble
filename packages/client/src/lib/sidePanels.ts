import type { RolePermission, TokenLibraryEntry, TokenPlayer } from '@fumblevtt/shared';
import type { ReactElement, ReactNode } from 'react';
import { create } from 'zustand';

export type DrawerSide = 'left' | 'right';

export type SidePanelAccess = {
  isAdmin: boolean;
  can: (permission: RolePermission) => boolean;
};

export type SidePanelBoard = {
  sceneId?: string;
  activeSceneId?: string;
  placeToken: (entry: TokenLibraryEntry) => void;
  placePlayerToken: (player: TokenPlayer) => void;
};

export type SidePanel = {
  /** Unique; the user's panel layout is saved by it. */
  id: string;
  title: string;
  icon: { active: ReactElement; inactive: ReactElement };
  side: DrawerSide;
  isAvailable?: (access: SidePanelAccess) => boolean;
  /** A hook counting what is new in the panel, shown on its button; 0 shows nothing. */
  useBadge?: () => number;
  render: (board: SidePanelBoard) => ReactNode;
};

const useRegistry = create<{ panels: SidePanel[] }>(() => ({ panels: [] }));

export function registerSidePanel(panel: SidePanel): void {
  useRegistry.setState(({ panels }) => {
    const index = panels.findIndex((other) => other.id === panel.id);
    return { panels: index < 0 ? [...panels, panel] : panels.with(index, panel) };
  });
}

export const getSidePanels = (): readonly SidePanel[] => useRegistry.getState().panels;

export const useSidePanels = (): readonly SidePanel[] => useRegistry((state) => state.panels);

export const isSidePanel = (id: string) => getSidePanels().some((panel) => panel.id === id);
