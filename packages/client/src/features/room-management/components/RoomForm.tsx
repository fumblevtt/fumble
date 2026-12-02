import { mutationKeys } from '@client/api/mutationKeys';
import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { accountModuleDownloads } from '@client/api/modules';
import { queryKeys } from '@client/api/queryKeys';
import { accountClient } from '@client/api/clients/account';
import { ModuleTable } from '@client/features/modules/components/ModuleTable';
import {
  emptyModuleSelection,
  moduleChanges,
  uploadModuleChanges,
} from '@client/features/modules/moduleSelection';
import { useModuleRows } from '@client/features/modules/useModuleRows';
import { DEFAULT_CROP, type ImageCrop, isNullOrWhitespace } from '@fumblevtt/shared';
import {
  DialogContent,
  DialogTrigger,
  Field,
  Input,
  Textarea,
  DialogActions,
  Button,
  makeStyles,
  mergeClasses,
  tokens,
  Tab,
  TabList,
} from '@fluentui/react-components';
import { PuzzlePieceRegular, SettingsRegular } from '@fluentui/react-icons';
import { useForm, useStore } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageCropPreview, ImageCropZoom } from '@client/components/Appearance/ImageCropEditor';
import { ImagePickerActions } from '@client/components/Appearance/ImagePickerActions';
import { showToast } from '@client/components/Toast/toast.service';
import i18n from '@client/lib/i18n';
import { queryClient } from '@client/lib/queryClient';
import { cropImage, isImageFile } from '@client/utils/userAppearance';
import { getRoomImageSrc } from '@client/utils/roomImage';

const useStyles = makeStyles({
  tabs: {
    marginBottom: tokens.spacingVerticalM,
  },
  hidden: {
    display: 'none',
  },
  contents: {
    display: 'contents',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },

  control: {
    minWidth: 0,
  },
  image: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalS,
    width: '100%',
    maxWidth: '360px',
  },
});

const COMPACT_QUERY = '(max-width: 600px)';
const BANNER_ASPECT = 2;
const BANNER_WIDTH = 1600;

type RoomImage = { url: string; crop: ImageCrop; file?: Blob };

async function toBannerFile({ url, crop, file }: RoomImage): Promise<File> {
  const original =
    file ?? (await fetch(url).then((response) => (response.ok ? response.blob() : null)));
  const banner =
    original &&
    (await cropImage(original, crop, { aspect: BANNER_ASPECT, maxWidth: BANNER_WIDTH }));
  if (!banner) throw new Error(i18n.t('roomCard.form.imageInvalid'));
  // The server stores the image under the file name's extension.
  return new File([banner], `banner.${banner.type.replace('image/', '')}`, { type: banner.type });
}

type RoomFormTab = 'general' | 'modules';

type EditedRoom = { id: string; name: string; description?: string | null; image?: string | null };

export type RoomCreateInput = {
  name: string;
  description: string;
  image?: File;
  modules: string[];
};

/** Creates a room with its modules, or, given one, edits its general settings under the given tabs. */
export function RoomForm({
  room,
  tabs,
  onCreate,
  onClose,
}: {
  room?: EditedRoom;
  tabs?: ReactNode;
  onCreate?: (input: RoomCreateInput) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const fieldOrientation = useMediaQuery(COMPACT_QUERY) ? 'vertical' : 'horizontal';
  const [tab, setTab] = useState<RoomFormTab>('general');

  const updateRoom = useMutation({
    mutationKey: mutationKeys.account.rooms.update,
    mutationFn: async ({
      id,
      ...form
    }: {
      id: string;
      name: string;
      description?: string;
      image?: RoomImage | null;
    }) => {
      const api = accountClient.account.rooms({ id });
      const response = await api.patch({
        name: form.name,
        description: form.description,
        image: form.image ? await toBannerFile(form.image) : undefined,
      });
      if (response.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      if (form.image === null && room?.image) {
        const removed = await api.image.delete();
        if (removed.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      }
    },
    onSuccess: (_data, { id }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.account.rooms }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.rooms }),
        queryClient.invalidateQueries({ queryKey: queryKeys.room(id).detail }),
      ]),
    onError: (error) => showToast({ intent: 'error', title: error.message }),
  });

  const downloads = accountModuleDownloads();

  const form = useForm({
    defaultValues: {
      name: room?.name ?? '',
      description: room?.description ?? '',
      image: undefined as RoomImage | null | undefined,
      modules: emptyModuleSelection,
    },
    onSubmit: async ({ value }) => {
      if (room) {
        const updated = await updateRoom.mutateAsync({ ...value, id: room.id }).then(
          () => true,
          () => false,
        );
        if (updated) onClose();
        return;
      }
      const failed = (error: unknown) => {
        showToast({
          intent: 'error',
          title: t('roomCard.form.createFailed'),
          text: error instanceof Error ? error.message : undefined,
        });
        return null;
      };
      const { modules: _selection, image: picked, ...input } = value;
      const image = picked ? await toBannerFile(picked).catch(failed) : undefined;
      if (image === null) return;
      // Picked folders upload only now; they then install like downloads.
      const uploaded = await uploadModuleChanges(changes, downloads.upload).catch(failed);
      if (!uploaded) return;
      const created = await onCreate?.({ ...input, image, modules: uploaded.install }).then(
        () => true,
        failed,
      );
      if (created) onClose();
    },
    // The name is on the general tab: show it when it is invalid.
    onSubmitInvalid: () => setTab('general'),
  });

  const selection = useStore(form.store, (state) => state.values.modules);
  const rows = useModuleRows([], selection);
  const changes = moduleChanges(rows);

  const currentImage: RoomImage | null = room?.image
    ? { url: getRoomImageSrc(room.image), crop: DEFAULT_CROP }
    : null;

  const changeImage = (file: File | null) => {
    const previous = form.getFieldValue('image');
    if (previous?.file) URL.revokeObjectURL(previous.url);
    form.setFieldValue(
      'image',
      file && { url: URL.createObjectURL(file), crop: DEFAULT_CROP, file },
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        return form.handleSubmit();
      }}
      className={classes.contents}
    >
      <DialogContent>
        {tabs ?? (
          <TabList
            className={classes.tabs}
            selectedValue={tab}
            onTabSelect={(_, data) => {
              if (data.value === 'general' || data.value === 'modules') setTab(data.value);
            }}
          >
            <Tab
              value="general"
              icon={<SettingsRegular />}
            >
              {t('roomCard.form.tabs.general')}
            </Tab>
            <Tab
              value="modules"
              icon={<PuzzlePieceRegular />}
            >
              {t('roomCard.form.tabs.modules')}
            </Tab>
          </TabList>
        )}
        {/* Both tabs stay mounted, so the form validates and keeps every field. */}
        <div className={mergeClasses(classes.form, tab !== 'general' && classes.hidden)}>
          <form.Field
            name="name"
            validators={{
              onChange: ({ value }) => {
                if (isNullOrWhitespace(value)) return t('roomCard.form.nameInvalid');
              },
            }}
          >
            {(field) => (
              <Field
                orientation={fieldOrientation}
                label={t('roomCard.form.name')}
                required
                validationState={field.state.meta.errors.length ? 'error' : undefined}
                validationMessage={field.state.meta.errors.join(' ')}
              >
                <Input
                  className={classes.control}
                  placeholder={t('roomCard.form.namePlaceholder')}
                  value={field.state.value}
                  onChange={(_ev, data) => field.handleChange(data.value)}
                />
              </Field>
            )}
          </form.Field>
          <form.Field name="description">
            {(field) => (
              <Field
                orientation={fieldOrientation}
                label={t('roomCard.form.description')}
              >
                <Textarea
                  className={classes.control}
                  placeholder={t('roomCard.form.descriptionPlaceholder')}
                  value={field.state.value}
                  onChange={(_ev, data) => field.handleChange(data.value)}
                  rows={8}
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="image">
            {(field) => {
              const image = field.state.value === undefined ? currentImage : field.state.value;
              const changeCrop = (crop: ImageCrop) => {
                if (image) field.handleChange({ ...image, crop });
              };
              return (
                <Field
                  orientation={fieldOrientation}
                  label={t('roomCard.form.image')}
                  hint={t('roomCard.form.imageHint')}
                >
                  <div className={classes.image}>
                    {image && (
                      <>
                        <ImageCropPreview
                          image={image.url}
                          crop={image.crop}
                          name=""
                          ringColor={tokens.colorNeutralBackground3}
                          aspect={BANNER_ASPECT}
                          onCropChange={changeCrop}
                        />
                        <ImageCropZoom
                          crop={image.crop}
                          onCropChange={changeCrop}
                        />
                      </>
                    )}
                    <ImagePickerActions
                      hasImage={Boolean(image)}
                      onPick={(file) => {
                        if (!isImageFile(file)) {
                          showToast({
                            intent: 'error',
                            title: t('roomCard.form.imageInvalid'),
                          });
                          return;
                        }
                        changeImage(file);
                      }}
                      onRemove={() => changeImage(null)}
                    />
                  </div>
                </Field>
              );
            }}
          </form.Field>
        </div>
        {!room && (
          <div className={mergeClasses(classes.form, tab !== 'modules' && classes.hidden)}>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <ModuleTable
                  rows={rows}
                  selection={selection}
                  onChange={(next) => form.setFieldValue('modules', next)}
                  downloads={downloads}
                  disabled={isSubmitting}
                />
              )}
            </form.Subscribe>
          </div>
        )}
      </DialogContent>

      <DialogActions>
        <DialogTrigger
          disableButtonEnhancement
          action="close"
        >
          <Button appearance="secondary">{t('common.cancel')}</Button>
        </DialogTrigger>
        <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
          {([canSubmit, isSubmitting]) => (
            <Button
              type="submit"
              appearance="primary"
              disabled={!canSubmit || isSubmitting}
            >
              {room ? t('roomCard.form.update') : t('roomCard.form.create')}
            </Button>
          )}
        </form.Subscribe>
      </DialogActions>
    </form>
  );
}
