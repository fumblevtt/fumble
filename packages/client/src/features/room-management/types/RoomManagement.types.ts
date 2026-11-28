import type { PlayerUpdateModel } from '@server/modules/player/model';
import type React from 'react';

export type UserFormRow = PlayerUpdateModel & {
  /** Client-only, stable React key (the user id, or a random id for unsaved users). */
  key: string;
};

export interface RoomManagementProps {
  children:
    | React.ReactNode
    | (({
        open,
        setOpen,
      }: {
        open: boolean;
        setOpen: React.Dispatch<React.SetStateAction<boolean>>;
      }) => React.ReactNode);
}
