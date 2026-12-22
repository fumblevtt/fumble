import { type DrawerSide, useDrawerStore } from '@client/stores/drawer';
import {
  type DrawerProps,
  InlineDrawer,
  makeStyles,
  mergeClasses,
  tokens,
  useRestoreFocusSource,
} from '@fluentui/react-components';
import { transition } from '@client/lib/motion';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowWidth } from '@client/hooks/useWindowWidth';
import { RAIL_GAP, RAIL_WIDTH } from './RailButton.styles';

// Chat, usually on the right, needs room for messages and dice results.
const DEFAULT_WIDTH = { left: 224, right: 320 };
const MIN_WIDTH = { left: 192, right: 280 };
const MAX_WIDTH = { left: 400, right: 480 };
// What a drawer leaves of the content beside it, however wide it is dragged.
const MIN_CONTENT_WIDTH = 360;

const preferredWidth = (side: DrawerSide, saved: number | null) =>
  Math.min(Math.max(saved || DEFAULT_WIDTH[side], MIN_WIDTH[side]), MAX_WIDTH[side]);
const COLLAPSE_THRESHOLD = 80;
const KEYBOARD_STEP = 16;
const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexShrink: 0,
    userSelect: 'auto',
  },
  // Over the content instead of beside it, where the window leaves too little room for both.
  overlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    zIndex: tokens.zIndexFloating,
    boxShadow: tokens.shadow16,
  },
  overlayLeft: { left: 0 },
  overlayRight: { right: 0 },
  // Leaves the rail uncovered, so another panel stays one click away.
  drawerOverlay: { maxWidth: `calc(100vw - ${RAIL_WIDTH}px)` },

  rootResizerActive: {
    userSelect: 'none',
  },

  // Keeps the board and the drawer's hover styles from reacting to the pointer while resizing.
  resizeShield: {
    position: 'fixed',
    inset: 0,
    zIndex: tokens.zIndexPriority,
    cursor: 'col-resize',
  },

  drawer: {
    height: '100%',
    border: 'none',
    willChange: 'width',
    transitionProperty: 'width',
    transitionDuration: '16.666ms', // 60fps
    // Flat on the app's background, like the rail.
    background: `${tokens.colorNeutralBackground2} !important`,
  },
  // Out of the tab order and the accessibility tree; its content keeps its state.
  drawerClosed: { visibility: 'hidden' },
  // Sets the drawer apart from the rail it shares the background with.
  drawerBesideRail: { borderLeft: `1px solid ${tokens.colorNeutralStroke3}` },

  // The gap between the drawer and the content card is what reads as the edge, so it is the handle.
  resizer: {
    width: tokens.spacingHorizontalS,
    height: '100%',
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    cursor: 'col-resize',
    border: 'none',
    minWidth: 'unset',
    borderRadius: tokens.borderRadiusNone,
    transform: 'translateX(100%)',
    zIndex: tokens.zIndexOverlay,
    outlineStyle: 'none',

    '&:after': {
      content: '""',
      position: 'absolute',
      width: '4px',
      height: '100%',
      left: 'calc(50% - 2px)',
    },
    '&:focus-visible:after': { backgroundColor: tokens.colorStrokeFocus2 },
    // Delayed fade in, instant fade out, like VS Code; matches the explorer Sash.
    '&:hover:after': {
      backgroundColor: tokens.colorBrandStroke1,
      ...transition('background-color'),
      transitionDelay: tokens.durationSlow,
    },
  },

  resizerActive: {
    '&:after': { backgroundColor: tokens.colorBrandStroke1 },
  },
  // Collapsed beside the rail, over the rail's own gap rather than the content.
  resizerCollapsedLeft: { transform: 'none', width: `${RAIL_GAP}px` },
  resizerRight: {
    right: 'auto',
    left: 0,
    transform: 'translateX(-100%)',
  },
});

export interface ResizableDrawerProps {
  side?: DrawerSide;
  open?: DrawerProps['open'];
  onOpenChange?: (open: boolean) => void;
  overlay?: boolean;

  children?: React.ReactNode;
}

export function ResizableDrawer({
  children,
  side = 'left',
  open,
  onOpenChange,
  overlay = false,
}: ResizableDrawerProps) {
  const { t } = useTranslation();
  const restoreFocusSourceAttributes = useRestoreFocusSource();
  const [isResizing, setIsResizing] = useState(false);
  const setWidth = useDrawerStore((s) => s.setWidth);
  const savedWidth = useDrawerStore((s) => (side === 'left' ? s.width : s.rightWidth));
  // Over the content, a drawer leaves the other one alone; beside it, both share the window.
  const otherWidth = useDrawerStore((s) =>
    overlay
      ? 0
      : side === 'left'
        ? s.rightOpen
          ? preferredWidth('right', s.rightWidth)
          : 0
        : s.leftOpen
          ? preferredWidth('left', s.width)
          : 0,
  );
  const windowWidth = useWindowWidth();
  const maxWidth = Math.max(
    MIN_WIDTH[side],
    Math.min(
      MAX_WIDTH[side],
      windowWidth - RAIL_WIDTH - otherWidth - (overlay ? 0 : MIN_CONTENT_WIDTH),
    ),
  );
  const clamp = (value: number) => Math.min(Math.max(value, MIN_WIDTH[side]), maxWidth);
  const width = open ? Math.min(preferredWidth(side, savedWidth), maxWidth) : 0;
  const sidebarRef = useRef<HTMLDivElement>(null);

  const resizeTo = useEffectEvent((clientX: number) => {
    if (!sidebarRef.current) return;
    const bounds = sidebarRef.current.getBoundingClientRect();
    const newWidth = side === 'left' ? clientX - bounds.left : bounds.right - clientX;
    const isCollapsed = newWidth < COLLAPSE_THRESHOLD;
    const clampedWidth = isCollapsed ? 0 : clamp(newWidth);
    sidebarRef.current.style.transitionProperty = isCollapsed ? 'none' : 'width';
    sidebarRef.current.style.width = `${clampedWidth}px`;
    setWidth(side, clampedWidth);
    onOpenChange?.(!isCollapsed);
  });

  const resizeBy = (delta: number) => {
    const next = width === 0 ? DEFAULT_WIDTH[side] : width + delta;
    const isCollapsed = next < COLLAPSE_THRESHOLD;
    setWidth(side, isCollapsed ? 0 : clamp(next));
    onOpenChange?.(!isCollapsed);
  };

  useEffect(() => {
    if (!isResizing) return;
    let frame: number | undefined;
    const onMouseMove = ({ clientX }: MouseEvent) => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => resizeTo(clientX));
    };
    const onMouseUp = () => setIsResizing(false);
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      document.body.style.cursor = '';
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizing]);

  const classes = useStyles();

  return (
    <div
      className={mergeClasses(
        classes.root,
        overlay && classes.overlay,
        overlay && (side === 'left' ? classes.overlayLeft : classes.overlayRight),
        isResizing && classes.rootResizerActive,
      )}
    >
      <div className="relative">
        <InlineDrawer
          {...restoreFocusSourceAttributes}
          ref={sidebarRef}
          style={{ width }}
          surfaceMotion={null}
          open
          as="aside"
          position={side === 'left' ? 'start' : 'end'}
          className={mergeClasses(
            classes.drawer,
            side === 'left' && width > 0 && classes.drawerBesideRail,
            overlay && classes.drawerOverlay,
            width === 0 && classes.drawerClosed,
          )}
          onMouseDown={(e) => {
            // Prevented mousedown stops Firefox's native drag, but fields need it to focus and textareas to resize, and text to be selected.
            const keep =
              '[draggable="true"], input, textarea, select, [contenteditable="true"], [data-selectable]';
            if (!(e.target as Element).closest(keep)) e.preventDefault();
          }}
        >
          {children}
        </InlineDrawer>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('board.sidebar.resize')}
          aria-valuenow={width}
          aria-valuemin={0}
          aria-valuemax={maxWidth}
          tabIndex={0}
          className={mergeClasses(
            classes.resizer,
            side === 'right' && classes.resizerRight,
            side === 'left' && width === 0 && !isResizing && classes.resizerCollapsedLeft,
            isResizing && classes.resizerActive,
          )}
          onMouseDown={() => setIsResizing(true)}
          onKeyDown={(event) => {
            const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft';
            const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
            if (event.key !== grow && event.key !== shrink) return;
            event.preventDefault();
            resizeBy(event.key === grow ? KEYBOARD_STEP : -KEYBOARD_STEP);
          }}
        />
      </div>
      {isResizing ? <div className={classes.resizeShield} /> : null}
    </div>
  );
}
