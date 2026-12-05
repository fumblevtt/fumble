import { PortraitEditor } from '@client/components/Appearance/PortraitEditor';
import { UserColorField } from '@client/components/Appearance/UserColorField';
import { showToast } from '@client/components/Toast/toast.service';
import { readTokenImage, usePaletteRgb } from '@client/utils/userAppearance';
import {
  DEFAULT_TOKEN,
  formatColor,
  parseColor,
  type TokenLibraryEntry,
  type TokenTemplate,
  USER_COLORS,
} from '@fumblevtt/shared';
import { Field, Input } from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TokenDialog, TokenShapeFields } from './TokenDialog';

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
  const { t } = useTranslation();
  const paletteRgb = usePaletteRgb();
  const [token, setToken] = useState<TokenTemplate>(() => ({
    ...DEFAULT_TOKEN,
    ...draft.entry?.token,
    name: draft.entry?.token?.name ?? draft.entry?.name ?? draft.name ?? '',
  }));
  const [loadingImage, setLoadingImage] = useState(false);
  const busy = pending || loadingImage;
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
    <TokenDialog
      title={draft.entry ? t('tokens.editor.edit') : t('tokens.new')}
      hint={t('tokens.editor.updates')}
      busy={busy}
      canSave={!!token.name.trim()}
      onSubmit={() => onSave({ ...token, name: token.name.trim() })}
      onClose={onClose}
      portrait={
        <PortraitEditor
          image={token.image}
          crop={token.crop}
          name={token.name}
          ringColor={formatColor(ringRgb, 'hex')}
          ringWidth={token.ringWidth}
          disabled={busy}
          onCropChange={(crop) => setToken({ ...token, crop })}
          onPick={(file) => void pickImage(file)}
          onRemove={() => setToken({ ...token, image: null, crop: DEFAULT_TOKEN.crop })}
        />
      }
    >
      <Field
        label={t('tokens.editor.name')}
        required
      >
        <Input
          required
          maxLength={200}
          value={token.name}
          disabled={busy}
          onChange={(_, data) => setToken({ ...token, name: data.value })}
        />
      </Field>
      <Field label={t('tokens.editor.ringColor')}>
        <UserColorField
          color={token.ringColor}
          defaultRgb={ringRgb}
          disabled={busy}
          onChange={(color) => setToken({ ...token, ringColor: color ?? DEFAULT_TOKEN.ringColor })}
        />
      </Field>
      <TokenShapeFields
        token={token}
        disabled={busy}
        onChange={setToken}
      />
    </TokenDialog>
  );
}
