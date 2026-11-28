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
import { registerToastController, type ToasterName } from './toast.service';

export interface ToastProps {
  id?: string;
  title: string;
  text?: string;
  body?: ReactNode;
  subtitle?: string;
  /** Replaces the intent's icon, e.g. with an avatar. */
  media?: ReactElement;
  /** Top right of the title, unless the toast is dismissible. */
  titleAction?: ReactElement;
  intent?: ToastIntent;
  timeout?: number;
  position?: ToastPosition;
  dismissible?: boolean;
  toaster?: ToasterName;
}

export const ToastProvider: React.FC<{
  children: ReactNode;
  toasterProps?: Omit<React.ComponentProps<typeof Toaster>, 'toasterId'>;
}> = ({ children, toasterProps }) => {
  const toasterId = useId('toaster');
  const controller = useToastController(toasterId);

  useEffect(() => {
    registerToastController(controller);
    return () => registerToastController(null);
  }, [controller]);

  return (
    <>
      {children}
      <Toaster
        toasterId={toasterId}
        {...toasterProps}
      />
    </>
  );
};

const useStyles = makeStyles({
  // Above the board's canvas and toolbars, and the notes and sheets shown over it.
  board: { zIndex: tokens.zIndexMessages },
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
      inline
    />
  );
}
