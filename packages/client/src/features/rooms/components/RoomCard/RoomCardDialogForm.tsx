import { mutationKeys } from '@client/api/mutationKeys';
import { accountClient } from '@client/api/clients/account';
import {
  accountModuleDownloads,
  useAccountModuleMutations,
  useAccountRoomModules,
} from '@client/api/modules';
import { ModuleTable } from '@client/features/modules/components/ModuleTable';
import {
  RemoveModulesDialog,
  useConfirmModuleRemoval,
} from '@client/features/modules/components/RemoveModulesDialog';
import {
  downloadIds,
  emptyModuleSelection,
  hasModuleChanges,
  moduleChanges,
  uploadModuleChanges,
} from '@client/features/modules/moduleSelection';
import { useModuleRows } from '@client/features/modules/useModuleRows';
import { createRoom, invalidateRoomLists } from '@client/features/rooms/api/rooms';
import { DEFAULT_CROP, type ImageCrop, isNullOrWhitespace } from '@fumblevtt/shared';
import {
  DialogBody,
  DialogSurface,
  DialogTitle,
  DialogContent,
  Field,
  Input,
  Textarea,
  DialogActions,
  Button,
  makeStyles,
  mergeClasses,
  tokens,
  Caption1,
  Tab,
  TabList,
} from '@fluentui/react-components';
import { useForm, useStore } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageCropPreview, ImageCropZoom } from '@client/components/Appearance/ImageCropEditor';
import { ImagePickerActions } from '@client/components/Appearance/ImagePickerActions';
import { showToast } from '@client/components/Toast/toast.service';
import i18n from '@client/lib/i18n';
import { cropImage, isImageFile } from '@client/utils/userAppearance';
import { getRoomImageSrc } from './RoomCard.utils';

const useStyles = makeStyles({
  surface: {
    width: '680px',
    maxWidth: 'calc(100vw - 32px)',
  },
  tabs: {
    marginBottom: tokens.spacingVerticalM,
  },
  hidden: {
    display: 'none',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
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

type RoomCardDialogTab = 'general' | 'modules';

type RoomCardDialogFormProps = {
  room?: { id: string; name: string; description?: string | null; image?: string | null } | null;
  onOpenChange?: (event: unknown, data: { open: boolean }) => void;
};

export function RoomCardDialogForm({ room, onOpenChange }: RoomCardDialogFormProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const [tab, setTab] = useState<RoomCardDialogTab>('general');

  const updateRoom = useMutation({
    mutationKey: mutationKeys.account.rooms.update,
    mutationFn: async (form: { name: string; description?: string; image?: RoomImage | null }) => {
      const roomApi = accountClient.account.rooms({ id: room!.id });
      const response = await roomApi.patch({
        name: form.name,
        description: form.description,
        image: form.image ? await toBannerFile(form.image) : undefined,
      });
      if (response.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      if (form.image === null && room?.image) {
        const removed = await roomApi.image.delete();
        if (removed.status !== 204) throw new Error(t('roomCard.form.updateFailed'));
      }
      return response;
    },
    onSuccess: invalidateRoomLists,
    onError: (error) => showToast({ intent: 'error', title: error.message }),
  });

  const installedModules = useAccountRoomModules(room?.id);
  const moduleMutations = useAccountModuleMutations();
  const removal = useConfirmModuleRemoval();
  const downloads = accountModuleDownloads(room?.id);

  const form = useForm({
    defaultValues: {
      name: room?.name ?? '',
      description: room?.description ?? '',
      image: undefined as RoomImage | null | undefined,
      modules: emptyModuleSelection,
    },
    onSubmit: async ({ value }) => {
      const failed = (title: string) => (error: unknown) => {
        showToast({
          intent: 'error',
          title,
          text: error instanceof Error ? error.message : undefined,
        });
        return null;
      };
      // Picked folders upload only now; they then install like downloads.
      const uploadChanges = () => uploadModuleChanges(changes, downloads.upload);
      if (!room) {
        const { modules: _selection, image: picked, ...input } = value;
        const image = picked
          ? await toBannerFile(picked).catch(failed(t('roomCard.form.createFailed')))
          : undefined;
        if (image === null) return;
        const uploaded = await uploadChanges().catch(failed(t('roomCard.form.createFailed')));
        if (!uploaded) return;
        const modules = uploaded.install;
        const transaction = createRoom({ ...input, image, modules });
        // A module is downloaded first; the dialog stays open if that fails.
        if (modules.length) {
          const created = await transaction
            .when('settled')
            .then(() => true, failed(t('roomCard.form.createFailed')));
          if (!created) return;
        }
        onOpenChange?.(null, { open: false });
        return;
      }
      if (hasModuleChanges(changes)) {
        if (!(await removal.confirm(changes.remove.map((row) => row.title)))) return;
        // Modules first: a download is what most likely fails, and then nothing is saved.
        const applied = await uploadChanges()
          .then((next) => moduleMutations.apply.mutateAsync({ roomId: room.id, changes: next }))
          .then(() => true, failed(t('modules.applyFailed')));
        if (!applied) return;
        void downloads.discard(downloadIds(value.modules));
        form.setFieldValue('modules', emptyModuleSelection);
      }
      const updated = await updateRoom.mutateAsync(value).then(
        () => true,
        () => false,
      );
      if (updated) onOpenChange?.(null, { open: false });
    },
    // The name is on the general tab: show it when it is invalid.
    onSubmitInvalid: () => setTab('general'),
    listeners: {
      onMount() {
        form.reset();
      },
    },
  });

  const selection = useStore(form.store, (state) => state.values.modules);
  const rows = useModuleRows(installedModules.data ?? [], selection);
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
    <DialogSurface className={classes.surface}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          return form.handleSubmit();
        }}
        className={classes.form}
      >
        <DialogBody>
          <DialogTitle>
            {room ? t('roomCard.form.editTitle') : t('roomCard.form.createTitle')}
          </DialogTitle>
          <DialogContent>
            <TabList
              className={classes.tabs}
              selectedValue={tab}
              onTabSelect={(_, data) => {
                if (data.value === 'general' || data.value === 'modules') setTab(data.value);
              }}
            >
              <Tab value="general">{t('roomCard.form.tabs.general')}</Tab>
              <Tab value="modules">{t('roomCard.form.tabs.modules')}</Tab>
            </TabList>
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
                    orientation="horizontal"
                    label={t('roomCard.form.name')}
                    required
                    validationState={field.state.meta.errors.length ? 'error' : undefined}
                    validationMessage={field.state.meta.errors.join(' ')}
                  >
                    <Input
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
                    orientation="horizontal"
                    label={t('roomCard.form.description')}
                  >
                    <Textarea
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
                      orientation="horizontal"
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
            <div className={mergeClasses(classes.form, tab !== 'modules' && classes.hidden)}>
              {installedModules.isError && <Caption1>{installedModules.error.message}</Caption1>}
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <ModuleTable
                    rows={rows}
                    selection={selection}
                    onChange={(next) => form.setFieldValue('modules', next)}
                    downloads={downloads}
                    // Unknown installed modules would read as unchecked: wait for them.
                    disabled={
                      isSubmitting || installedModules.isLoading || installedModules.isError
                    }
                  />
                )}
              </form.Subscribe>
            </div>
            <RemoveModulesDialog {...removal.dialogProps} />
          </DialogContent>

          <DialogActions>
            <Button
              appearance="secondary"
              onClick={() => onOpenChange?.(null, { open: false })}
            >
              {t('common.cancel')}
            </Button>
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
        </DialogBody>
      </form>
    </DialogSurface>
  );
}
