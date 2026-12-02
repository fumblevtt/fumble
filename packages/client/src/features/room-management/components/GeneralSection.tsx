import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { roomApi, type RoomScope } from '@client/api/room/roomApi';
import { ImageCropField } from '@client/components/Appearance/ImageCropField';
import { showToast } from '@client/components/Toast/toast.service';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { queryClient } from '@client/lib/queryClient';
import { getRoomImageSrc } from '@client/utils/roomImage';
import { DEFAULT_CROP, type ImageCrop, isNullOrWhitespace } from '@fumblevtt/shared';
import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  makeStyles,
  Subtitle2,
  Textarea,
  tokens,
} from '@fluentui/react-components';
import { Delete20Regular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BANNER_ASPECT, BANNER_MIN_WIDTH, type RoomImage, toBannerFile } from './roomImage';
import { NextSessionField } from './NextSessionField';
import { COMPACT_QUERY } from './RoomManagement.styles';
import { SectionLayout } from './SectionLayout';
import { useSectionSave } from './sections';

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  control: { minWidth: 0 },
  image: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalS,
    width: '100%',
    maxWidth: '480px',
  },
  // Apart from the rest, so it is not hit on the way to Save.
  danger: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    marginTop: tokens.spacingVerticalXL,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorStatusDangerBorder1}`,
  },
  dangerText: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    flex: '1 1 240px',
  },
  muted: { color: tokens.colorNeutralForeground3 },
  deleteButton: {
    backgroundColor: tokens.colorStatusDangerBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': {
      backgroundColor: tokens.colorStatusDangerBackground3Hover,
      color: tokens.colorNeutralForegroundOnBrand,
    },
    ':hover:active': {
      backgroundColor: tokens.colorStatusDangerBackground3Pressed,
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
});

type EditedRoom = {
  id: string;
  name: string;
  description?: string | null;
  image?: string | null;
  nextGameAt?: Date | string | null;
};

const sameDay = (a: Date | null, b: Date | null) =>
  a === b || (!!a && !!b && a.toDateString() === b.toDateString());

/** The room's name, description and image: what players see on the join page and in the lobby. */
export function GeneralSection({
  room,
  scope,
  title,
  onDelete,
}: {
  room: EditedRoom;
  scope: RoomScope;
  title: string;
  /** Deletes the room; without it, the room cannot be deleted from here. */
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const orientation = useMediaQuery(COMPACT_QUERY) ? 'vertical' : 'horizontal';
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description ?? '');
  // undefined: unchanged; null: removed.
  const [image, setImage] = useState<RoomImage | null | undefined>(undefined);
  const [savedNextGame] = useState(() => (room.nextGameAt ? new Date(room.nextGameAt) : null));
  const [nextGame, setNextGame] = useState(savedNextGame);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const nameInvalid = isNullOrWhitespace(name);

  const updateRoom = useMutation({
    mutationKey: mutationKeys.account.rooms.update,
    mutationFn: async () => {
      const api = roomApi(room.id, scope);
      const response = await api.patch({
        name,
        description,
        image: image ? await toBannerFile(image) : undefined,
        // Left out unless changed: an image makes this a form, where undefined would be sent too.
        ...(sameDay(nextGame, savedNextGame) ? {} : { nextGameAt: nextGame }),
      });
      if (response.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      if (image === null && room.image) {
        const removed = await api.image.delete();
        if (removed.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      }
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.account.rooms }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.rooms }),
        queryClient.invalidateQueries({ queryKey: queryKeys.room(room.id).detail }),
      ]),
    onError: (error) => showToast({ intent: 'error', title: error.message }),
  });

  const dirty =
    name !== room.name ||
    description !== (room.description ?? '') ||
    image !== undefined ||
    !sameDay(nextGame, savedNextGame);

  useSectionSave('general', dirty, async () => {
    setSubmitted(true);
    if (nameInvalid) return false;
    return updateRoom.mutateAsync().then(
      () => true,
      () => false,
    );
  });

  const changeImage = (file: File | null) => {
    if (image?.file) URL.revokeObjectURL(image.url);
    setImage(file && { url: URL.createObjectURL(file), crop: DEFAULT_CROP, file });
  };
  const shown =
    image === undefined
      ? room.image
        ? { url: getRoomImageSrc(room.image), crop: DEFAULT_CROP }
        : null
      : image;
  const changeCrop = (crop: ImageCrop) => {
    if (shown) setImage({ ...shown, crop });
  };

  return (
    <SectionLayout
      title={title}
      subtitle={t('roomManagement.sections.general.subtitle')}
    >
      <div className={classes.form}>
        <Field
          orientation={orientation}
          label={t('roomCard.form.name')}
          required
          validationState={submitted && nameInvalid ? 'error' : undefined}
          validationMessage={submitted && nameInvalid ? t('roomCard.form.nameInvalid') : undefined}
        >
          <Input
            className={classes.control}
            placeholder={t('roomCard.form.namePlaceholder')}
            value={name}
            onChange={(_, data) => setName(data.value)}
          />
        </Field>
        <Field
          orientation={orientation}
          label={t('roomCard.form.description')}
        >
          <Textarea
            className={classes.control}
            placeholder={t('roomCard.form.descriptionPlaceholder')}
            value={description}
            onChange={(_, data) => setDescription(data.value)}
            rows={6}
          />
        </Field>
        <Field
          orientation={orientation}
          label={t('roomCard.form.image')}
          hint={t('roomCard.form.imageHint')}
        >
          <div className={classes.image}>
            <ImageCropField
              image={shown?.url ?? null}
              crop={shown?.crop ?? DEFAULT_CROP}
              aspect={BANNER_ASPECT}
              label={t('crop.roomImage')}
              minResultWidth={BANNER_MIN_WIDTH}
              onCropChange={changeCrop}
              onPick={changeImage}
              onRemove={() => changeImage(null)}
            />
          </div>
        </Field>
        <Field
          orientation={orientation}
          label={t('schedule.nextSession')}
        >
          <NextSessionField
            value={nextGame}
            onChange={setNextGame}
          />
        </Field>
        {onDelete && (
          <section
            className={classes.danger}
            aria-label={t('roomManagement.delete.title')}
          >
            <div className={classes.dangerText}>
              <Subtitle2>{t('roomManagement.delete.title')}</Subtitle2>
              <Body1 className={classes.muted}>{t('roomManagement.delete.description')}</Body1>
            </div>
            <Button
              className={classes.deleteButton}
              icon={<Delete20Regular />}
              onClick={() => setConfirmDelete(true)}
            >
              {t('roomManagement.delete.action')}
            </Button>
          </section>
        )}
      </div>
      <Dialog
        modalType="alert"
        open={confirmDelete}
        onOpenChange={(_, data) => setConfirmDelete(data.open)}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{t('roomCard.deleteDialog.title')}</DialogTitle>
            <DialogContent>{t('roomCard.deleteDialog.body', { name: room.name })}</DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                onClick={() => setConfirmDelete(false)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                className={classes.deleteButton}
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete?.();
                }}
              >
                {t('common.delete')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </SectionLayout>
  );
}
