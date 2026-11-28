import { type DrawerSide, useDrawerStore } from '@client/stores/drawer';
import {
  type DrawerProps,
  InlineDrawer,
  makeStyles,
  mergeClasses,
  tokens,
  useRestoreFocusSource,
} from '@fluentui/react-components';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const MIN_SIDEBAR_WIDTH = 160;
const COLLAPSE_THRESHOLD = 80;
const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexShrink: 0,
    userSelect: 'auto',
  },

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
    background: `${tokens.colorNeutralBackground2} !important`,
  },

  resizer: {
    width: '8px',
    height: '100%',
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    cursor: 'col-resize',
    border: 'none',
    minWidth: 'unset',
    borderRadius: tokens.borderRadiusNone,
    transform: 'translateX(50%)',
    zIndex: tokens.zIndexOverlay,

    '&:before': {
      content: '""',
      position: 'absolute',
      borderRightWidth: '1px',
      borderRightStyle: 'solid',
      borderRightColor: tokens.colorNeutralBackground5,
      width: '1px',
      height: '100%',
      left: '3px',
    },
    '&:after': { content: '""', position: 'absolute', width: '4px', height: '100%', left: '2px' },
    // Delayed fade in, instant fade out, like VS Code; matches the explorer Sash.
    '&:hover:after': {
      backgroundColor: tokens.colorBrandStroke1,
      transitionProperty: 'background-color',
      transitionDuration: '0.1s',
      transitionTimingFunction: 'ease-out',
      transitionDelay: '0.3s',
    },
  },

  resizerActive: {
    '&:after': { backgroundColor: tokens.colorBrandStroke1 },
  },
  resizerRight: {
    right: 'auto',
    left: 0,
    transform: 'translateX(-50%)',
    '&:before': {
      borderRightWidth: 0,
      borderLeftWidth: '1px',
      borderLeftStyle: 'solid',
      borderLeftColor: tokens.colorNeutralBackground5,
      left: '4px',
    },
  },
  resizerCollapsed: {
    '&:before': {
      borderRightWidth: 0,
      borderLeftWidth: 0,
    },
  },
});

export interface ResizableDrawerProps {
  side?: DrawerSide;
  open?: DrawerProps['open'];
  onOpenChange?: (open: boolean) => void;

  children?: React.ReactNode;
}

export function ResizableDrawer({
  children,
  side = 'left',
  open,
  onOpenChange,
}: ResizableDrawerProps) {
  const restoreFocusSourceAttributes = useRestoreFocusSource();
  const [isResizing, setIsResizing] = useState(false);
  const setWidth = useDrawerStore((s) => s.setWidth);
  const savedWidth = useDrawerStore((s) => (side === 'left' ? s.width : s.rightWidth));
  const width = open ? Math.max(savedWidth ?? 0, MIN_SIDEBAR_WIDTH) : 0;
  const sidebarRef = useRef<HTMLDivElement>(null);

  const resizeTo = useEffectEvent((clientX: number) => {
    if (!sidebarRef.current) return;
    const bounds = sidebarRef.current.getBoundingClientRect();
    const newWidth = side === 'left' ? clientX - bounds.left : bounds.right - clientX;
    const isCollapsed = newWidth < COLLAPSE_THRESHOLD;
    const clampedWidth = isCollapsed ? 0 : Math.max(newWidth, MIN_SIDEBAR_WIDTH);
    sidebarRef.current.style.transitionProperty = isCollapsed ? 'none' : 'width';
    sidebarRef.current.style.width = `${clampedWidth}px`;
    setWidth(side, clampedWidth);
    onOpenChange?.(!isCollapsed);
  });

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
    <div className={mergeClasses(classes.root, isResizing && classes.rootResizerActive)}>
      <div className="relative">
        <InlineDrawer
          {...restoreFocusSourceAttributes}
          ref={sidebarRef}
          style={{ width }}
          surfaceMotion={null}
          open
          as="aside"
          position={side === 'left' ? 'start' : 'end'}
          className={classes.drawer}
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
          className={mergeClasses(
            classes.resizer,
            side === 'right' && classes.resizerRight,
            isResizing && classes.resizerActive,
            width === 0 && !isResizing && classes.resizerCollapsed,
          )}
          onMouseDown={() => setIsResizing(true)}
        />
      </div>
      {isResizing ? <div className={classes.resizeShield} /> : null}
    </div>
  );
}
