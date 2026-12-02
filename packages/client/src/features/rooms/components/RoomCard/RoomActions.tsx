import { Button, Dialog, Tooltip } from '@fluentui/react-components';
import { Edit20Regular } from '@fluentui/react-icons';
import type { Transaction } from '@tanstack/db';
import { useState } from 'react';
import type { RoomListItemDTO } from '@server/modules/room/model';
import { useTranslation } from 'react-i18next';
import { showToast } from '@client/components/Toast/toast.service';
import { RoomManagementDialog } from '@client/features/room-management/components/RoomManagement';

export interface RoomActionsProps {
  room: RoomListItemDTO;
  onDelete: (roomId: string) => Transaction;
}

/** Opens room management: everything about the room, invite links and deleting it included. */
export function RoomActions({ room, onDelete }: RoomActionsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  if (!room.canManage) return null;

  const deleteRoom = () => {
    setOpen(false);
    onDelete(room.id)
      .when('settled')
      .catch((error: unknown) =>
        showToast({
          intent: 'error',
          title: t('roomCard.deleteFailed'),
          text: error instanceof Error ? error.message : undefined,
        }),
      );
  };

  return (
    <>
      <Tooltip
        content={t('roomCard.edit')}
        relationship="description"
      >
        <Button
          appearance="subtle"
          icon={<Edit20Regular />}
          aria-label={t('roomCard.manage', { name: room.name })}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(true);
          }}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </Tooltip>

      <Dialog
        modalType="non-modal"
        open={open}
        onOpenChange={(_event, data) => setOpen(data.open)}
      >
        <RoomManagementDialog
          room={room}
          scope="account"
          isGamemaster
          isRoomAdmin
          onDelete={deleteRoom}
          onClose={() => setOpen(false)}
        />
      </Dialog>
    </>
  );
}
