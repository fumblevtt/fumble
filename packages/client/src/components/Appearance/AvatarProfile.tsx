import type { AvatarImage } from '@client/api/player/useSettings';
import { type UserAppearance, useUserRgb } from '@client/utils/userAppearance';
import { DEFAULT_CROP, displayName, formatColor } from '@fumblevtt/shared';
import { PortraitEditor } from './PortraitEditor';

export interface AvatarProfileProps {
  preview: UserAppearance;
  image: AvatarImage | null;
  disabled?: boolean;
  onImageChange: (image: AvatarImage | null) => void;
}

export function AvatarProfile({ preview, image, disabled, onImageChange }: AvatarProfileProps) {
  const userRgb = useUserRgb();

  // Only images reach here: the field turns down anything else.
  const pickImage = (file: File) =>
    onImageChange({ file, url: URL.createObjectURL(file), crop: DEFAULT_CROP });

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
