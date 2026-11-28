import type { AvatarImage } from '@client/api/player/useSettings';
import { showToast } from '@client/components/Toast/toast.service';
import { isImageFile, type UserAppearance, useUserRgb } from '@client/utils/userAppearance';
import { DEFAULT_CROP, displayName, formatColor } from '@fumblevtt/shared';
import { useTranslation } from 'react-i18next';
import { PortraitEditor } from './PortraitEditor';

export interface AvatarProfileProps {
  preview: UserAppearance;
  image: AvatarImage | null;
  disabled?: boolean;
  onImageChange: (image: AvatarImage | null) => void;
}

export function AvatarProfile({ preview, image, disabled, onImageChange }: AvatarProfileProps) {
  const { t } = useTranslation();
  const userRgb = useUserRgb();

  const pickImage = (file: File) => {
    if (!isImageFile(file)) {
      showToast({ intent: 'error', title: t('settings.avatar.invalid') });
      return;
    }
    onImageChange({ file, url: URL.createObjectURL(file), crop: DEFAULT_CROP });
  };

  return (
    <PortraitEditor
      image={image?.url ?? null}
      crop={image?.crop ?? DEFAULT_CROP}
      name={displayName(preview)}
      ringColor={formatColor(userRgb(preview), 'hex')}
      disabled={disabled}
      onCropChange={(crop) => {
        if (image) onImageChange({ ...image, crop });
      }}
      onPick={pickImage}
      onRemove={() => onImageChange(null)}
    />
  );
}
