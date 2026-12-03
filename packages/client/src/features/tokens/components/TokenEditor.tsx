import { PortraitEditor } from '@client/components/Appearance/PortraitEditor';
import { UserColorField } from '@client/components/Appearance/UserColorField';
import { showToast } from '@client/components/Toast/toast.service';
import { WheelSlider } from '@client/components/WheelSlider';
import { readTokenImage, usePaletteRgb } from '@client/utils/userAppearance';
import {
  DEFAULT_TOKEN,
  formatColor,
  parseColor,
  type TokenLibraryEntry,
  type TokenTemplate,
  USER_COLORS,
} from '@fumblevtt/shared';
import {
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
  Text,
  tokens,
} from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  surface: { maxWidth: '720px' },
  content: {
    display: 'grid',
    gridTemplateColumns: '240px 1fr',
    gap: tokens.spacingHorizontalXXL,
    alignItems: 'start',
    '@media (max-width: 640px)': { gridTemplateColumns: '1fr', justifyItems: 'center' },
  },
  fields: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    width: '100%',
    minWidth: 0,
  },
  dimensions: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: tokens.spacingHorizontalM },
  hint: { color: tokens.colorNeutralForeground3 },
});

export type TokenEditorDraft = {
  entry?: TokenLibraryEntry;
  parentPath: string | null;
  name?: string;
};

export function TokenEditor({
  draft,
  pending,
  onSave,
  onClose,
}: {
  draft: TokenEditorDraft;
  pending: boolean;
  onSave: (token: TokenTemplate) => void;
  onClose: () => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const paletteRgb = usePaletteRgb();
  const [token, setToken] = useState<TokenTemplate>(() => ({
    ...DEFAULT_TOKEN,
    ...draft.entry?.token,
    name: draft.entry?.token?.name ?? draft.entry?.name ?? draft.name ?? '',
  }));
  const [loadingImage, setLoadingImage] = useState(false);
  const busy = pending || loadingImage;
  const followsPlayer = !!token.playerId;
  const named = USER_COLORS.find((color) => color === token.ringColor);
  const ringRgb = parseColor(token.ringColor)?.rgb ?? paletteRgb(named ?? 'cranberry');

  const pickImage = async (file: File) => {
    setLoadingImage(true);
    try {
      const image = await readTokenImage(file);
      setToken((current) => ({ ...current, image, crop: DEFAULT_TOKEN.crop }));
    } catch (error) {
      console.error('Failed to read token image', error);
      showToast({ intent: 'error', title: t('tokens.errors.image') });
    } finally {
      setLoadingImage(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(_, data) => {
        if (!data.open && !busy) onClose();
      }}
    >
      <DialogSurface className={classes.surface}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave({ ...token, name: token.name.trim() });
          }}
        >
          <DialogBody>
            <DialogTitle>{draft.entry ? t('tokens.editor.edit') : t('tokens.new')}</DialogTitle>
            <DialogContent className={classes.content}>
              <PortraitEditor
                image={token.image}
                crop={token.crop}
                name={token.name}
                ringColor={formatColor(ringRgb, 'hex')}
                ringWidth={token.ringWidth}
                disabled={busy || followsPlayer}
                onCropChange={(crop) => setToken({ ...token, crop })}
                onPick={(file) => void pickImage(file)}
                onRemove={() => setToken({ ...token, image: null, crop: DEFAULT_TOKEN.crop })}
              />
              <div className={classes.fields}>
                <Field
                  label={t('tokens.editor.name')}
                  hint={followsPlayer ? t('tokens.editor.followsPlayer') : undefined}
                  required
                >
                  <Input
                    required
                    maxLength={200}
                    value={token.name}
                    disabled={busy || followsPlayer}
                    onChange={(_, data) => setToken({ ...token, name: data.value })}
                  />
                </Field>
                <Field label={t('tokens.editor.ringColor')}>
                  <UserColorField
                    color={token.ringColor}
                    defaultRgb={ringRgb}
                    disabled={busy || followsPlayer}
                    onChange={(color) =>
                      setToken({ ...token, ringColor: color ?? DEFAULT_TOKEN.ringColor })
                    }
                  />
                </Field>
                <Field label={t('tokens.editor.ringWidth', { width: token.ringWidth })}>
                  <WheelSlider
                    disabled={busy}
                    min={0}
                    max={32}
                    value={token.ringWidth}
                    onChange={(ringWidth) => setToken({ ...token, ringWidth })}
                  />
                </Field>
                <div className={classes.dimensions}>
                  {(['width', 'height'] as const).map((field) => (
                    <Field
                      key={field}
                      label={t(`tokens.editor.${field}`)}
                    >
                      <Input
                        type="number"
                        required
                        min={0.25}
                        max={20}
                        step={0.25}
                        value={String(token[field])}
                        disabled={busy}
                        onChange={(_, data) => setToken({ ...token, [field]: Number(data.value) })}
                      />
                    </Field>
                  ))}
                </div>
                <Text
                  size={200}
                  className={classes.hint}
                >
                  {t('tokens.editor.updates')}
                </Text>
              </div>
            </DialogContent>
            <DialogActions>
              <Button
                disabled={busy}
                onClick={onClose}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={busy || !token.name.trim()}
              >
                {t('common.save')}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
