import { cropImageStyle } from '@client/utils/crop';
import { TOKEN_SIZE, userAvatarProps } from '@client/utils/userAppearance';
import type { ImageCrop } from '@fumblevtt/shared';
import { Avatar, Caption1, makeStyles, tokens } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { ImageCropField } from './ImageCropField';

const RESULT_SIZE = 56;
const EMPTY_SIZE = 160;

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalS,
    width: '240px',
    maxWidth: '100%',
  },
  result: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    alignSelf: 'flex-start',
  },
  // The cropped picture as it shows: round, in its ring.
  ring: {
    position: 'relative',
    flexShrink: 0,
    boxSizing: 'border-box',
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusCircular,
  },
  image: {
    position: 'absolute',
    maxWidth: 'none',
    maxHeight: 'none',
    objectFit: 'cover',
  },
  muted: { color: tokens.colorNeutralForeground3 },
  initials: { fontSize: '56px' },
});

/** A round picture: a user's avatar or a token. Without one, the initials show in its place. */
export function PortraitEditor({
  image,
  crop,
  name,
  ringColor,
  ringWidth = 0,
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
  const { t } = useTranslation();
  const ring = (ringWidth * RESULT_SIZE) / TOKEN_SIZE;

  return (
    <div className={classes.root}>
      <ImageCropField
        image={image}
        crop={crop}
        shape="circle"
        label={t('crop.portrait')}
        maxStageHeight={240}
        disabled={disabled}
        empty={
          <Avatar
            {...userAvatarProps({ name, color: ringColor })}
            size={128}
            className={classes.initials}
            style={{ width: EMPTY_SIZE, height: EMPTY_SIZE }}
          />
        }
        onCropChange={onCropChange}
        onPick={onPick}
        onRemove={onRemove}
      />
      {image && (
        <div className={classes.result}>
          <div
            className={classes.ring}
            style={{
              width: RESULT_SIZE,
              height: RESULT_SIZE,
              border: `${ring}px solid ${ringColor}`,
              backgroundColor: ringColor,
            }}
          >
            <img
              className={classes.image}
              src={image}
              alt=""
              style={cropImageStyle(crop)}
            />
          </div>
          <Caption1 className={classes.muted}>{t('crop.result')}</Caption1>
        </div>
      )}
    </div>
  );
}
