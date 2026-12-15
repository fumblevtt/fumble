import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { AudioPlayerStrip } from '@client/features/audio/components/AudioPlayer';
import {
  type DrawerSide,
  isSidePanel,
  type SidePanel,
  type SidePanelBoard,
} from '@client/lib/sidePanels';
import { useDrawerStore } from '@client/stores/drawer';
import {
  Button,
  CounterBadge,
  MenuItem,
  makeStyles,
  mergeClasses,
  tokens,
  Tooltip,
  useId,
} from '@fluentui/react-components';
import { mountIn } from '@client/lib/motion';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { useSidebarPanels } from '../hooks/useSidebarPanels';
import { ResizableDrawer } from './ResizableDrawer';
import { useRailButtonStyles } from './RailButton.styles';

export const DRAWER_PANEL_DRAG_TYPE = 'application/x-fumblevtt-drawer-panel';
const DRAG_IMAGE_GAP = 16;

/** Too narrow for drawers beside the content: one at a time, over it. */
export const useNarrowLayout = () => useMediaQuery('(max-width: 1100px)');

const useStyles = makeStyles({
  // Lays the panel out as the drawer would, leaving the drawer's foot to the audio player.
  panelBody: {
    alignSelf: 'stretch',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  shown: { display: 'contents' },
  hidden: { display: 'none' },
  // Empty, it is still tall enough to drop a panel into.
  panelItems: {
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    flexShrink: 0,
    minHeight: '40px',
  },
  panelItemsLast: { flexGrow: 1 },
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
});

export interface SideDrawerProps {
  side: DrawerSide;
  board: SidePanelBoard;
  overlay: boolean;
}

export function SideDrawer({ side, board, overlay }: SideDrawerProps) {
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
      overlay={overlay}
    >
      <div className={classes.panelBody}>
        {panels.map((panel) => (
          <div
            key={panel.id}
            className={panel === shown ? classes.shown : classes.hidden}
          >
            {panel.render(board)}
          </div>
        ))}
      </div>
      {side === 'left' && <AudioPlayerStrip />}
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

  return (
    <div
      className={mergeClasses(
        classes.panelItems,
        side === 'right' && classes.panelItemsLast,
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

const useBadgeStyles = makeStyles({
  icon: { position: 'relative', display: 'inline-flex' },
  badge: {
    position: 'absolute',
    top: '-6px',
    right: '-8px',
    ...mountIn(
      { from: { opacity: 0, transform: 'scale(0.5)' }, to: { opacity: 1, transform: 'scale(1)' } },
      tokens.durationFast,
      tokens.curveDecelerateMax,
    ),
  },
});

function BadgedIcon({
  icon,
  useBadge,
  id,
}: {
  icon: ReactElement;
  useBadge: () => number;
  id: string;
}) {
  const classes = useBadgeStyles();
  const { t } = useTranslation();
  const count = useBadge();
  return (
    <span className={classes.icon}>
      {icon}
      {count > 0 && (
        <CounterBadge
          id={id}
          className={classes.badge}
          count={count}
          color="danger"
          size="small"
          aria-label={t('board.sidebar.badge', { count })}
        />
      )}
    </span>
  );
}

export interface DrawerToggleButtonProps {
  panel: SidePanel;
  side: DrawerSide;
}

export function DrawerToggleButton({
  panel: { id: panel, title, icon, useBadge },
  side,
}: DrawerToggleButtonProps) {
  const badgeId = useId('panel-badge');
  const railButton = useRailButtonStyles();
  const { t } = useTranslation();
  const label = t(title);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const isActive = useDrawerStore((state) =>
    side === 'left'
      ? state.leftOpen && state.leftActive === panel
      : state.rightOpen && state.rightActive === panel,
  );
  const toggle = useDrawerStore((state) => state.toggle);
  const setOpen = useDrawerStore((state) => state.setOpen);
  const movePanel = useDrawerStore((state) => state.movePanel);
  const narrow = useNarrowLayout();

  return (
    <>
      <Tooltip
        withArrow
        content={label}
        relationship="label"
        positioning="after"
        showDelay={500}
        hideDelay={0}
      >
        <Button
          className={mergeClasses(railButton.button, isActive && railButton.active)}
          data-drawer-panel={panel}
          aria-pressed={isActive}
          onClick={() => {
            toggle(side, panel);
            if (narrow) setOpen(side === 'left' ? 'right' : 'left', false);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setContextMenu({ x: event.clientX, y: event.clientY });
          }}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(DRAWER_PANEL_DRAG_TYPE, panel);
            const { height } = event.currentTarget.getBoundingClientRect();
            event.dataTransfer.setDragImage(event.currentTarget, -DRAG_IMAGE_GAP, height / 2);
          }}
          aria-describedby={useBadge && badgeId}
          icon={
            useBadge ? (
              <BadgedIcon
                icon={isActive ? icon.active : icon.inactive}
                useBadge={useBadge}
                id={badgeId}
              />
            ) : isActive ? (
              icon.active
            ) : (
              icon.inactive
            )
          }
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
