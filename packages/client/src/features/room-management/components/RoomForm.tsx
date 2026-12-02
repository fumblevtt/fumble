import { useMediaQuery } from '@client/hooks/useMediaQuery';
import { accountModuleDownloads } from '@client/api/modules';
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
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageCropField } from '@client/components/Appearance/ImageCropField';
import { showToast } from '@client/components/Toast/toast.service';
import { BANNER_ASPECT, BANNER_MIN_WIDTH, type RoomImage, toBannerFile } from './roomImage';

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
    maxWidth: '480px',
  },
});

const COMPACT_QUERY = '(max-width: 600px)';
type RoomFormTab = 'general' | 'modules';

export type RoomCreateInput = {
  name: string;
  description: string;
  image?: File;
  modules: string[];
};

/** Creates a room with its modules. Editing one is the room management's general section. */
export function RoomForm({
  onCreate,
  onClose,
}: {
  onCreate: (input: RoomCreateInput) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const fieldOrientation = useMediaQuery(COMPACT_QUERY) ? 'vertical' : 'horizontal';
  const [tab, setTab] = useState<RoomFormTab>('general');

  const downloads = accountModuleDownloads();

  const form = useForm({
    defaultValues: {
      name: '',
      description: '',
      image: undefined as RoomImage | null | undefined,
      modules: emptyModuleSelection,
    },
    onSubmit: async ({ value }) => {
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
      const created = await onCreate({
        ...input,
        image,
        modules: uploaded.install,
      }).then(() => true, failed);
      if (created) onClose();
    },
    // The name is on the general tab: show it when it is invalid.
    onSubmitInvalid: () => setTab('general'),
  });

  const selection = useStore(form.store, (state) => state.values.modules);
  const rows = useModuleRows([], selection);
  const changes = moduleChanges(rows);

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
              const image = field.state.value ?? null;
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
                    <ImageCropField
                      image={image?.url ?? null}
                      crop={image?.crop ?? DEFAULT_CROP}
                      aspect={BANNER_ASPECT}
                      label={t('crop.roomImage')}
                      minResultWidth={BANNER_MIN_WIDTH}
                      onCropChange={changeCrop}
                      onPick={changeImage}
                      onRemove={() => changeImage(null)}
                    />
                  </div>
                </Field>
              );
            }}
          </form.Field>
        </div>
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
              {t('roomCard.form.create')}
            </Button>
          )}
        </form.Subscribe>
      </DialogActions>
    </form>
  );
}
