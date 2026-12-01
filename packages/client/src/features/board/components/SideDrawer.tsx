import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import {
  type DrawerSide,
  isSidePanel,
  type SidePanel,
  type SidePanelBoard,
} from '@client/lib/sidePanels';
import { useDrawerStore } from '@client/stores/drawer';
import {
  Button,
  MenuItem,
  makeStyles,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSidebarPanels } from '../hooks/useSidebarPanels';
import { ResizableDrawer } from './ResizableDrawer';

export const DRAWER_PANEL_DRAG_TYPE = 'application/x-fumblevtt-drawer-panel';
const DRAG_IMAGE_GAP = 16;

const useStyles = makeStyles({
  shown: { display: 'contents' },
  hidden: { display: 'none' },
  panelItems: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    position: 'relative',
  },
  rightSidebar: {
    display: 'flex',
    flexShrink: 0,
    flexDirection: 'column',
    alignItems: 'center',
    // 40px inside the border, so the buttons' hover does not cover it.
    width: '41px',
    height: '100%',
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground3,
    borderLeft: `1px solid ${tokens.colorNeutralStroke2}`,
    position: 'relative',
  },
  panelItem: {
    display: 'flex',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
  },
  insertionBefore: {
    '&:before': {
      content: '""',
      position: 'absolute',
      top: 0,
      left: tokens.spacingHorizontalS,
      right: tokens.spacingHorizontalS,
      borderTop: `2px solid ${tokens.colorBrandStroke1}`,
      pointerEvents: 'none',
      zIndex: tokens.zIndexOverlay,
    },
  },
  insertionAfter: {
    '&:after': {
      content: '""',
      position: 'absolute',
      bottom: 0,
      left: tokens.spacingHorizontalS,
      right: tokens.spacingHorizontalS,
      borderBottom: `2px solid ${tokens.colorBrandStroke1}`,
      pointerEvents: 'none',
      zIndex: tokens.zIndexOverlay,
    },
  },
  activeLeft: {
    position: 'relative',
    '&:before': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      borderLeft: `2px solid ${tokens.colorBrandForeground1}`,
    },
  },
  activeRight: {
    position: 'relative',
    '&:before': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
      borderRight: `2px solid ${tokens.colorBrandForeground1}`,
    },
  },
});

export interface SideDrawerProps {
  side: DrawerSide;
  board: SidePanelBoard;
}

export function SideDrawer({ side, board }: SideDrawerProps) {
  const classes = useStyles();
  const panels = useSidebarPanels(side);
  const requested = useDrawerStore((state) =>
    side === 'left' ? state.leftActive : state.rightActive,
  );
  const open = useDrawerStore((state) => (side === 'left' ? state.leftOpen : state.rightOpen));
  const setOpen = useDrawerStore((state) => state.setOpen);
  const shown = panels.find((panel) => panel.id === requested) ?? panels[0];

  return (
    <ResizableDrawer
      side={side}
      open={open}
      onOpenChange={(nextOpen) => setOpen(side, nextOpen)}
    >
      {panels.map((panel) => (
        <div
          key={panel.id}
          className={panel === shown ? classes.shown : classes.hidden}
        >
          {panel.render(board)}
        </div>
      ))}
    </ResizableDrawer>
  );
}

export interface DrawerPanelSidebarProps {
  side: DrawerSide;
}

export function DrawerPanelSidebar({ side }: DrawerPanelSidebarProps) {
  const classes = useStyles();
  const [insertBefore, setInsertBefore] = useState<string | null>();
  const movePanel = useDrawerStore((state) => state.movePanel);
  const panels = useSidebarPanels(side);
  const availablePanels = panels.map((panel) => panel.id);
  const getInsertBefore = (target: EventTarget | null, clientY: number): string | null => {
    const targetElement = target instanceof Element ? target.closest('[data-drawer-panel]') : null;
    const targetPanel = targetElement?.getAttribute('data-drawer-panel');
    if (!targetElement || !targetPanel || !availablePanels.includes(targetPanel)) return null;

    const targetIndex = availablePanels.indexOf(targetPanel);
    const targetBounds = targetElement.getBoundingClientRect();
    return clientY < targetBounds.top + targetBounds.height / 2
      ? targetPanel
      : (availablePanels[targetIndex + 1] ?? null);
  };

  if (side === 'right' && !availablePanels.length) return null;

  return (
    <div
      className={mergeClasses(
        side === 'right' ? classes.rightSidebar : classes.panelItems,
        insertBefore === null && !availablePanels.length && classes.insertionBefore,
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(DRAWER_PANEL_DRAG_TYPE)) {
          setInsertBefore(undefined);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setInsertBefore(getInsertBefore(event.target, event.clientY));
      }}
      onDragLeave={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        setInsertBefore(undefined);
      }}
      onDrop={(event) => {
        const panel = event.dataTransfer.getData(DRAWER_PANEL_DRAG_TYPE);
        if (!isSidePanel(panel)) {
          setInsertBefore(undefined);
          return;
        }
        event.preventDefault();
        movePanel(panel, side, getInsertBefore(event.target, event.clientY) ?? undefined);
        setInsertBefore(undefined);
      }}
    >
      {panels.map((panel, index) => (
        <div
          key={panel.id}
          className={mergeClasses(
            classes.panelItem,
            insertBefore === panel.id && classes.insertionBefore,
            insertBefore === null && index === panels.length - 1 && classes.insertionAfter,
          )}
        >
          <DrawerToggleButton
            panel={panel}
            side={side}
          />
        </div>
      ))}
    </div>
  );
}

export interface DrawerToggleButtonProps {
  panel: SidePanel;
  side: DrawerSide;
}

export function DrawerToggleButton({
  panel: { id: panel, title, icon },
  side,
}: DrawerToggleButtonProps) {
  const classes = useStyles();
  const { t } = useTranslation();
  const label = t(title);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const isActive = useDrawerStore((state) =>
    side === 'left'
      ? state.leftOpen && state.leftActive === panel
      : state.rightOpen && state.rightActive === panel,
  );
  const toggle = useDrawerStore((state) => state.toggle);
  const movePanel = useDrawerStore((state) => state.movePanel);

  return (
    <>
      <Tooltip
        withArrow
        content={label}
        relationship="label"
        positioning={side === 'left' ? 'after' : 'before'}
        showDelay={500}
        hideDelay={0}
      >
        <Button
          className={
            isActive ? (side === 'left' ? classes.activeLeft : classes.activeRight) : undefined
          }
          data-drawer-panel={panel}
          aria-pressed={isActive}
          onClick={() => toggle(side, panel)}
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY });
          }}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(DRAWER_PANEL_DRAG_TYPE, panel);
            const { width, height } = event.currentTarget.getBoundingClientRect();
            event.dataTransfer.setDragImage(
              event.currentTarget,
              side === 'left' ? -DRAG_IMAGE_GAP : width + DRAG_IMAGE_GAP,
              height / 2,
            );
          }}
          icon={isActive ? icon.active : icon.inactive}
          appearance="subtle"
          shape="square"
          size="large"
        />
      </Tooltip>
      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        <MenuItem
          onClick={() => {
            movePanel(panel, side === 'left' ? 'right' : 'left');
            setContextMenu(null);
          }}
        >
          {t(side === 'left' ? 'board.sidebar.moveToRight' : 'board.sidebar.moveToLeft')}
        </MenuItem>
      </ContextMenu>
    </>
  );
}
