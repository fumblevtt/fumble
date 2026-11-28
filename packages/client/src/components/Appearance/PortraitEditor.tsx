import type { ImageCrop } from '@fumblevtt/shared';
import { makeStyles, tokens } from '@fluentui/react-components';
import { ImageCropPreview, ImageCropZoom } from './ImageCropEditor';
import { ImagePickerActions } from './ImagePickerActions';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalM,
    width: '200px',
  },
});

export function PortraitEditor({
  image,
  crop,
  name,
  ringColor,
  ringWidth,
  disabled = false,
  onCropChange,
  onPick,
  onRemove,
}: {
  image: string | null;
  crop: ImageCrop;
  name: string;
  ringColor: string;
  ringWidth?: number;
  disabled?: boolean;
  onCropChange: (crop: ImageCrop) => void;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const classes = useStyles();
  return (
    <div className={classes.root}>
      <ImageCropPreview
        image={image}
        crop={crop}
        name={name}
        ringColor={ringColor}
        ringWidth={ringWidth}
        disabled={disabled}
        onCropChange={onCropChange}
      />
      {image && (
        <ImageCropZoom
          crop={crop}
          disabled={disabled}
          onCropChange={onCropChange}
        />
      )}
      <ImagePickerActions
        hasImage={!!image}
        disabled={disabled}
        onPick={onPick}
        onRemove={onRemove}
      />
    </div>
  );
}
