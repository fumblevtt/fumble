import {
  makeStyles,
  Toaster,
  tokens,
  type ToastIntent,
  type ToastPosition,
  useId,
  useToastController,
} from '@fluentui/react-components';
import React, { type ReactElement, type ReactNode, useEffect } from 'react';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { registerToastController, type ToasterName } from './toast.service';

// On phones, the lobby and join page float a search bar at the bottom (64-72px high, with its
// margin): toasts go above it.
const PHONE_QUERY = '(max-width: 600px)';
const PHONE_OFFSET = { vertical: 88 };

export interface ToastProps {
  id?: string;
  title: string;
  text?: string;
  body?: ReactNode;
  subtitle?: string;
  /** Replaces the intent's icon, e.g. with an avatar. */
  media?: ReactElement;
  /** Top right of the title, left of the close button. */
  titleAction?: ReactElement;
  intent?: ToastIntent;
  timeout?: number;
  position?: ToastPosition;
  /** Shows a close button; on by default. */
  dismissible?: boolean;
  toaster?: ToasterName;
}

export const ToastProvider: React.FC<{
  children: ReactNode;
  toasterProps?: Omit<React.ComponentProps<typeof Toaster>, 'toasterId'>;
}> = ({ children, toasterProps }) => {
  const toasterId = useId('toaster');
  const controller = useToastController(toasterId);
  const phone = useMediaQuery(PHONE_QUERY);

  useEffect(() => {
    registerToastController(controller);
    return () => registerToastController(null);
  }, [controller]);

  return (
    <>
      {children}
      <Toaster
        toasterId={toasterId}
        pauseOnHover
        offset={phone ? PHONE_OFFSET : undefined}
        {...toasterProps}
      />
    </>
  );
};

// Clears the board's bottom row of controls (zoom, undo, help): 56px with its margin.
const BOARD_OFFSET = { vertical: 64 };

const useStyles = makeStyles({
  // Above the board's canvas and toolbars, and the notes and sheets shown over it.
  board: {
    zIndex: tokens.zIndexMessages,
    // The outline sets a toast apart from the card's same background, where dark mode hides shadows.
    '& .fui-Toast': {
      width: '260px',
      boxSizing: 'border-box',
      padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      boxShadow: tokens.shadow16,
    },
    '& .fui-ToastTitle': { minWidth: 0 },
    '& .fui-ToastBody': { minWidth: 0, paddingTop: '2px' },
  },
});

export function BoardToaster() {
  const classes = useStyles();
  const toasterId = useId('board-toaster');
  const controller = useToastController(toasterId);

  useEffect(() => {
    registerToastController(controller, 'board');
    return () => registerToastController(null, 'board');
  }, [controller]);

  return (
    <Toaster
      className={classes.board}
      toasterId={toasterId}
      pauseOnHover
      inline
      limit={3}
      offset={BOARD_OFFSET}
    />
  );
}
