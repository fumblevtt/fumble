import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useRef } from 'react';

const KEYBOARD_STEP = 16;

const useStyles = makeStyles({
  sash: {
    position: 'relative',
    flexShrink: 0,
    // Grabbable 8px, highlighted 4px, like the drawer resizer.
    height: '8px',
    marginTop: '-4px',
    marginBottom: '-4px',
    zIndex: 2,
    cursor: 'row-resize',
    touchAction: 'none',
    '::before': {
      content: '""',
      position: 'absolute',
      top: '2px',
      bottom: '2px',
      left: 0,
      right: 0,
    },
    // Delayed fade in, instant fade out, like VS Code.
    ':hover::before': {
      backgroundColor: tokens.colorBrandStroke1,
      transitionProperty: 'background-color',
      transitionDuration: '0.1s',
      transitionTimingFunction: 'ease-out',
      transitionDelay: '0.3s',
    },
    ':active::before': { backgroundColor: tokens.colorBrandStroke1, transitionDelay: '0s' },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}` },
  },
});

export type SashProps = {
  label: string;
  className?: string;
  onDragStart: () => void;
  onDrag: (delta: number) => void;
  onDragEnd: () => void;
  onStep: (step: number) => void;
};

export function Sash({ label, className, onDragStart, onDrag, onDragEnd, onStep }: SashProps) {
  const classes = useStyles();
  const startY = useRef<number | null>(null);
  const end = () => {
    if (startY.current === null) return;
    startY.current = null;
    onDragEnd();
  };
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      tabIndex={0}
      className={mergeClasses(classes.sash, className)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        startY.current = event.clientY;
        onDragStart();
      }}
      onPointerMove={(event) => {
        if (startY.current !== null) onDrag(event.clientY - startY.current);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        const step = { ArrowUp: -KEYBOARD_STEP, ArrowDown: KEYBOARD_STEP }[event.key];
        if (!step) return;
        event.preventDefault();
        onStep(step);
      }}
    />
  );
}
