import { cropImageStyle, cropTravel } from '@client/utils/crop';
import { TOKEN_SIZE, userAvatarProps } from '@client/utils/userAppearance';
import { DEFAULT_CROP, type ImageCrop } from '@fumblevtt/shared';
import {
  Avatar,
  Button,
  makeStyles,
  mergeClasses,
  Slider,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { ArrowCounterclockwiseRegular, ZoomInRegular, ZoomOutRegular } from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

const PREVIEW_SIZE = 200;

const useStyles = makeStyles({
  preview: {
    position: 'relative',
    flexShrink: 0,
    width: `${PREVIEW_SIZE}px`,
    height: `${PREVIEW_SIZE}px`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusCircular,
    boxShadow: tokens.shadow4,
    touchAction: 'none',
  },
  wide: {
    width: '100%',
    height: 'auto',
    borderRadius: tokens.borderRadiusMedium,
  },
  draggable: {
    cursor: 'grab',
    ':active': { cursor: 'grabbing' },
  },
  image: {
    position: 'absolute',
    maxWidth: 'none',
    maxHeight: 'none',
    objectFit: 'cover',
    userSelect: 'none',
    pointerEvents: 'none',
  },
  avatar: {
    width: '100%',
    height: '100%',
    fontSize: '64px',
  },
  zoom: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    alignSelf: 'stretch',
    minWidth: 0,
  },
  zoomIcon: { flexShrink: 0, fontSize: '16px', color: tokens.colorNeutralForeground3 },
  zoomSlider: { flex: 1, minWidth: 0 },
});

type CropDrag = {
  pointerId: number;
  clientX: number;
  clientY: number;
  cropX: number;
  cropY: number;
  travelX: number;
  travelY: number;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));

const NUDGE = 0.05;
const NUDGES: Partial<Record<string, { x: number; y: number }>> = {
  ArrowLeft: { x: -NUDGE, y: 0 },
  ArrowRight: { x: NUDGE, y: 0 },
  ArrowUp: { x: 0, y: -NUDGE },
  ArrowDown: { x: 0, y: NUDGE },
};

export function ImageCropPreview({
  image,
  crop,
  name,
  ringColor,
  ringWidth = 0,
  aspect = 1,
  disabled = false,
  onCropChange,
}: {
  image: string | null;
  crop: ImageCrop;
  name: string;
  ringColor: string;
  ringWidth?: number;
  aspect?: number;
  disabled?: boolean;
  onCropChange: (crop: ImageCrop) => void;
}) {
  const classes = useStyles();
  const { t } = useTranslation();
  const drag = useRef<CropDrag | null>(null);
  const canPan = !disabled && !!image;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const shown = event.currentTarget.querySelector('img');
    if (!canPan || !shown?.naturalWidth || !shown.naturalHeight) return;
    const travel = cropTravel(
      crop.zoom,
      shown.naturalWidth,
      shown.naturalHeight,
      event.currentTarget.clientWidth,
      event.currentTarget.clientHeight,
    );
    if (travel.x <= 0 && travel.y <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      cropX: crop.x,
      cropY: crop.y,
      travelX: travel.x,
      travelY: travel.y,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const pan = (from: number, delta: number, travel: number) =>
      travel > 0 ? clamp(from - delta / travel) : from;
    onCropChange({
      ...crop,
      x: pan(start.cropX, event.clientX - start.clientX, start.travelX),
      y: pan(start.cropY, event.clientY - start.clientY, start.travelY),
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const nudge = NUDGES[event.key];
    if (!canPan || !nudge) return;
    event.preventDefault();
    onCropChange({ ...crop, x: clamp(crop.x + nudge.x), y: clamp(crop.y + nudge.y) });
  };

  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className={mergeClasses(
        classes.preview,
        aspect !== 1 && classes.wide,
        canPan && classes.draggable,
      )}
      role="group"
      aria-label={t('crop.preview')}
      tabIndex={canPan ? 0 : undefined}
      onKeyDown={onKeyDown}
      style={{
        border: `${(ringWidth * PREVIEW_SIZE) / TOKEN_SIZE}px solid ${ringColor}`,
        backgroundColor: ringColor,
        aspectRatio: aspect,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      {image ? (
        <img
          className={classes.image}
          src={image}
          alt=""
          draggable={false}
          style={cropImageStyle(crop)}
        />
      ) : (
        <Avatar
          {...userAvatarProps({ name, color: ringColor })}
          size={128}
          className={classes.avatar}
        />
      )}
    </div>
  );
}

export function ImageCropZoom({
  crop,
  disabled = false,
  onCropChange,
}: {
  crop: ImageCrop;
  disabled?: boolean;
  onCropChange: (crop: ImageCrop) => void;
}) {
  const classes = useStyles();
  const { t, i18n } = useTranslation();
  const percent = new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent' });
  return (
    <div className={classes.zoom}>
      <ZoomOutRegular
        className={classes.zoomIcon}
        aria-hidden
      />
      <Slider
        className={classes.zoomSlider}
        size="small"
        aria-label={t('crop.zoom')}
        aria-valuetext={percent.format(crop.zoom)}
        disabled={disabled}
        min={100}
        max={400}
        value={Math.round(crop.zoom * 100)}
        onChange={(_, data) => onCropChange({ ...crop, zoom: data.value / 100 })}
      />
      <ZoomInRegular
        className={classes.zoomIcon}
        aria-hidden
      />
      <Tooltip
        content={t('crop.reset')}
        relationship="label"
      >
        <Button
          size="small"
          appearance="subtle"
          icon={<ArrowCounterclockwiseRegular />}
          disabled={disabled}
          onClick={() => onCropChange(DEFAULT_CROP)}
        />
      </Tooltip>
    </div>
  );
}
