import { createRoom } from '@client/features/rooms/api/rooms';
import { RoomForm } from '@client/features/room-management/components/RoomForm';
import { DialogBody, DialogSurface, DialogTitle, makeStyles } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  surface: {
    width: '680px',
    maxWidth: 'calc(100vw - 32px)',
  },
});

export function RoomCardDialogForm({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const classes = useStyles();
  return (
    <DialogSurface className={classes.surface}>
      <DialogBody>
        <DialogTitle>{t('roomCard.form.createTitle')}</DialogTitle>
        <RoomForm
          onClose={onClose}
          onCreate={async (input) => {
            const transaction = createRoom(input);
            // A module is downloaded first; the dialog stays open if that fails.
            if (input.modules.length) await transaction.when('settled');
          }}
        />
      </DialogBody>
    </DialogSurface>
  );
}
