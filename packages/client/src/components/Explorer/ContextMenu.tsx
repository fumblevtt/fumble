import { Menu, MenuList, MenuPopover, MenuTrigger } from '@fluentui/react-components';
import type { ReactNode } from 'react';

export type ContextMenuPosition = { x: number; y: number };

export interface ContextMenuProps {
  position: ContextMenuPosition | null;
  onClose: () => void;
  children: ReactNode;
}

export function ContextMenu({ position, onClose, children }: ContextMenuProps) {
  const { x, y } = position ?? { x: 0, y: 0 };

  return (
    <Menu
      open={position !== null}
      onOpenChange={(_, data) => {
        if (!data.open) onClose();
      }}
      positioning={{
        position: 'below',
        align: 'start',
        target: {
          getBoundingClientRect: () => ({
            x,
            y,
            left: x,
            top: y,
            right: x,
            bottom: y,
            width: 0,
            height: 0,
          }),
        },
      }}
    >
      <MenuTrigger disableButtonEnhancement>
        <span
          hidden
          aria-hidden
        />
      </MenuTrigger>
      <MenuPopover onClick={(event) => event.stopPropagation()}>
        <MenuList>{children}</MenuList>
      </MenuPopover>
    </Menu>
  );
}
