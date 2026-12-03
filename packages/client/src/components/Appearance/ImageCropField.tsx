import {
  type Corner,
  cropOfFrame,
  cropRegion,
  type Frame,
  MAX_CROP_ZOOM,
  moveFrame,
  resizeFrame,
  scaleFrame,
} from '@client/utils/crop';
import { isImageFile } from '@client/utils/userAppearance';
import { DEFAULT_CROP, type ImageCrop } from '@fumblevtt/shared';
import {
  Button,
  Caption1,
  makeStyles,
  mergeClasses,
  Spinner,
  Text,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowCounterclockwiseRegular,
  ArrowDownloadRegular,
  DeleteRegular,
  ErrorCircleRegular,
  ImageAddRegular,
  ZoomInRegular,
  ZoomOutRegular,
} from '@fluentui/react-icons';
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

/** Smallest frame on screen, so its corners stay apart enough to grab. */
const MIN_FRAME_PX = 40;
/** One arrow key press moves the frame by this part of the largest frame. */
const NUDGE = 0.02;
const STEP = 1.15;
const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se'];
const CURSORS: Record<Corner, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
};

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    width: '100%',
    minWidth: 0,
  },
  // The handles sit on the picture's edge, so only the picture and its dimming are clipped.
  stage: {
    position: 'relative',
    alignSelf: 'center',
    touchAction: 'none',
    userSelect: 'none',
  },
  clip: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground6,
  },
  picture: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  },
  // The rest of the picture stays in view, dimmed.
  frame: {
    position: 'absolute',
    boxSizing: 'border-box',
    // White on any picture; the dimming around it gives the contrast.
    border: '2px solid #ffffff',
    boxShadow: '0 0 0 9999px rgba(12, 12, 16, 0.58)',
    cursor: 'move',
    outlineStyle: 'none',
    ':focus-visible': {
      border: `2px solid ${tokens.colorStrokeFocus2}`,
    },
  },
  circle: { borderRadius: '50%' },
  thirds: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    backgroundImage: [
      'linear-gradient(90deg, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.4) calc(33.33% - 0.5px), rgba(255,255,255,0.4) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.67% - 0.5px), rgba(255,255,255,0.4) calc(66.67% - 0.5px), rgba(255,255,255,0.4) calc(66.67% + 0.5px), transparent calc(66.67% + 0.5px))',
      'linear-gradient(180deg, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.4) calc(33.33% - 0.5px), rgba(255,255,255,0.4) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.67% - 0.5px), rgba(255,255,255,0.4) calc(66.67% - 0.5px), rgba(255,255,255,0.4) calc(66.67% + 0.5px), transparent calc(66.67% + 0.5px))',
    ].join(', '),
  },
  handle: {
    position: 'absolute',
    width: '14px',
    height: '14px',
    boxSizing: 'border-box',
    borderRadius: tokens.borderRadiusSmall,
    border: `1px solid ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorNeutralBackground1,
    // A larger target than it looks, for fingers.
    '::after': { content: '""', position: 'absolute', inset: '-10px' },
  },
  loading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '160px',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground6,
  },
  zone: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalS,
    minHeight: '160px',
    padding: tokens.spacingHorizontalL,
    boxSizing: 'border-box',
    border: `${tokens.strokeWidthThick} dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    textAlign: 'center',
  },
  zoneOver: {
    border: `${tokens.strokeWidthThick} solid ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
  },
  zoneError: {
    border: `${tokens.strokeWidthThick} solid ${tokens.colorPaletteRedBorder2}`,
    backgroundColor: tokens.colorPaletteRedBackground1,
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalM,
  },
  zoneIcon: { fontSize: '32px', color: tokens.colorNeutralForeground3 },
  errorIcon: { fontSize: '28px', color: tokens.colorPaletteRedForeground1 },
  errorText: { color: tokens.colorPaletteRedForeground1 },
  muted: { color: tokens.colorNeutralForeground3 },
  warning: { color: tokens.colorPaletteDarkOrangeForeground1 },
  controls: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalXS,
  },
  spacer: { flex: 1 },
  danger: { color: tokens.colorPaletteRedForeground1 },
  hidden: { display: 'none' },
});

type Size = { width: number; height: number };

/** Pictures already read: shown again, as after a discard, they keep their place at once. */
const naturalSizes = new Map<string, Size>();

type Gesture =
  | { kind: 'move'; pointerId: number; from: { x: number; y: number }; frame: Frame }
  | { kind: 'resize'; pointerId: number; corner: Corner; frame: Frame };

export interface ImageCropFieldProps {
  /** The picture, or null for none yet. */
  image: string | null;
  crop: ImageCrop;
  /** Width over height of the result. */
  aspect?: number;
  shape?: 'rect' | 'circle';
  /** Names the frame for screen readers: "Visible part of the room image". */
  label: string;
  /** Result width in pixels under which it may look blurry; warns when the crop is smaller. */
  minResultWidth?: number;
  /** Largest picture on screen; it is never wider than the field. */
  maxStageHeight?: number;
  /** Shown instead of the drop area while there is no picture, like an avatar's initials. */
  empty?: ReactNode;
  disabled?: boolean;
  onCropChange: (crop: ImageCrop) => void;
  /** Only image files: anything else shows an error here. */
  onPick: (file: File) => void;
  onRemove: () => void;
}

/**
 * Picks a picture and the part of it to use. The whole picture stays in view, dimmed outside a
 * frame of the result's shape: the frame moves, and resizes from its corners, always keeping that
 * shape. Buttons, the wheel and keys (arrows move, + and - resize) do the same. Empty, it takes a
 * picture chosen, dropped or pasted.
 */
export function ImageCropField({
  image,
  crop,
  aspect = 1,
  shape = 'rect',
  label,
  minResultWidth,
  maxStageHeight = 320,
  empty,
  disabled = false,
  onCropChange,
  onPick,
  onRemove,
}: ImageCropFieldProps) {
  const classes = useStyles();
  const { t } = useTranslation();
  const hintId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [natural, setNatural] = useState<(Size & { src: string }) | null>(null);
  const [available, setAvailable] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);

  // Measured before the first paint, so the picture never shows at no size.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    setAvailable(root.clientWidth);
    const observer = new ResizeObserver(() => setAvailable(root.clientWidth));
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const size = natural?.src === image ? natural : image ? (naturalSizes.get(image) ?? null) : null;
  // Too narrow for every control with its words: Replace keeps only its icon.
  const narrow = available > 0 && available < 280;
  const scale = size ? Math.min(available / size.width, maxStageHeight / size.height) : 0;
  const largest = size ? Math.min(size.width, size.height * aspect) : 0;
  const minWidth = size ? Math.max(largest / MAX_CROP_ZOOM, MIN_FRAME_PX / scale) : 0;
  const frame = size ? cropRegion(size.width, size.height, crop, aspect) : null;
  const blurry = !!minResultWidth && !!frame && frame.width < minResultWidth;

  const emit = (next: Frame) => {
    if (size) onCropChange(cropOfFrame(next, size.width, size.height, aspect));
  };

  const pick = (file: File | undefined) => {
    if (!file || disabled) return;
    if (!isImageFile(file)) {
      setRejected(file.name);
      return;
    }
    setRejected(null);
    onPick(file);
  };

  /** Below 1: a smaller frame, a closer crop. */
  const zoomBy = (factor: number) => {
    if (size && frame && !disabled) {
      emit(scaleFrame(frame, factor, size.width, size.height, aspect, minWidth));
    }
  };
  // The wheel resizes the frame only once it has focus: otherwise it scrolls the page past it.
  // A passive listener could not keep the page from scrolling.
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (document.activeElement !== frameRef.current) return;
    event.preventDefault();
    zoomBy(event.deltaY > 0 ? STEP : 1 / STEP);
  });
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const listener = (event: WheelEvent) => onWheel(event);
    stage.addEventListener('wheel', listener, { passive: false });
    return () => stage.removeEventListener('wheel', listener);
  }, [size]);

  const toImage = (event: React.PointerEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    return {
      x: (event.clientX - (rect?.left ?? 0)) / scale,
      y: (event.clientY - (rect?.top ?? 0)) / scale,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!size || !frame || disabled || event.button !== 0) return;
    // Pressed anywhere on the picture, the frame takes focus, and with it the wheel.
    event.preventDefault();
    frameRef.current?.focus({ preventScroll: true });
    const target = event.target as HTMLElement;
    const corner = target.dataset.corner as Corner | undefined;
    const point = toImage(event);
    let start = frame;
    if (!corner && !target.dataset.frame) {
      // A press beside the frame brings it there.
      start = moveFrame(
        frame,
        point.x - (frame.x + frame.width / 2),
        point.y - (frame.y + frame.height / 2),
        size.width,
        size.height,
      );
      emit(start);
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = corner
      ? { kind: 'resize', pointerId: event.pointerId, corner, frame: start }
      : { kind: 'move', pointerId: event.pointerId, from: point, frame: start };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId || !size) return;
    const point = toImage(event);
    emit(
      active.kind === 'move'
        ? moveFrame(
            active.frame,
            point.x - active.from.x,
            point.y - active.from.y,
            size.width,
            size.height,
          )
        : resizeFrame(
            active.frame,
            active.corner,
            point,
            size.width,
            size.height,
            aspect,
            minWidth,
          ),
    );
  };

  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!size || !frame || disabled) return;
    const step = largest * NUDGE;
    const moves: Partial<Record<string, [number, number]>> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      emit(moveFrame(frame, move[0], move[1], size.width, size.height));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomBy(1 / STEP);
    } else if (event.key === '-') {
      event.preventDefault();
      zoomBy(STEP);
    }
  };

  const fileInputElement = (
    <input
      ref={fileInput}
      className={classes.hidden}
      type="file"
      accept="image/*"
      disabled={disabled}
      aria-hidden
      tabIndex={-1}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        pick(file);
      }}
    />
  );
  const choose = () => fileInput.current?.click();

  let body: ReactNode;
  if (rejected) {
    body = (
      <div
        className={mergeClasses(classes.zone, classes.zoneError)}
        role="alert"
      >
        <ErrorCircleRegular
          className={classes.errorIcon}
          aria-hidden
        />
        <Text
          weight="semibold"
          className={classes.errorText}
        >
          {t('image.invalid')}
        </Text>
        <Caption1 className={classes.muted}>
          {t('image.invalidDetail', { name: rejected })}
        </Caption1>
        <Button
          disabled={disabled}
          onClick={choose}
        >
          {t('image.chooseAnother')}
        </Button>
      </div>
    );
  } else if (dragOver) {
    body = (
      <div className={mergeClasses(classes.zone, classes.zoneOver)}>
        <ArrowDownloadRegular
          className={classes.zoneIcon}
          aria-hidden
        />
        <Text weight="semibold">{t('image.dropHere')}</Text>
      </div>
    );
  } else if (!image) {
    body = empty ? (
      <div className={classes.empty}>
        {empty}
        <Button
          size="small"
          icon={<ImageAddRegular />}
          disabled={disabled}
          onClick={choose}
        >
          {t('image.choose')}
        </Button>
      </div>
    ) : (
      <div className={classes.zone}>
        <ImageAddRegular
          className={classes.zoneIcon}
          aria-hidden
        />
        <Text>{t('image.drop')}</Text>
        <Button
          disabled={disabled}
          onClick={choose}
        >
          {t('image.choose')}
        </Button>
        <Caption1 className={classes.muted}>{t('image.formats')}</Caption1>
      </div>
    );
  } else {
    body = (
      <>
        {!size && (
          <div
            className={classes.loading}
            role="status"
          >
            <Spinner
              size="small"
              label={t('image.reading')}
            />
          </div>
        )}
        <div
          ref={stageRef}
          className={size ? classes.stage : classes.hidden}
          style={size ? { width: size.width * scale, height: size.height * scale } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <div className={classes.clip}>
            <img
              className={classes.picture}
              src={image}
              alt=""
              draggable={false}
              onLoad={(event) => {
                const read = {
                  width: event.currentTarget.naturalWidth,
                  height: event.currentTarget.naturalHeight,
                };
                naturalSizes.set(image, read);
                setNatural({ src: image, ...read });
              }}
            />
            {frame && (
              <div
                ref={frameRef}
                className={mergeClasses(classes.frame, shape === 'circle' && classes.circle)}
                data-frame="true"
                role="group"
                aria-roledescription={t('crop.frameRole')}
                aria-label={label}
                aria-describedby={hintId}
                tabIndex={disabled ? undefined : 0}
                onKeyDown={onKeyDown}
                style={{
                  left: frame.x * scale,
                  top: frame.y * scale,
                  width: frame.width * scale,
                  height: frame.height * scale,
                }}
              >
                {shape === 'rect' && <div className={classes.thirds} />}
              </div>
            )}
          </div>
          {frame &&
            !disabled &&
            CORNERS.map((corner) => (
              <span
                key={corner}
                className={classes.handle}
                data-corner={corner}
                aria-hidden
                style={{
                  left: (corner.endsWith('w') ? frame.x : frame.x + frame.width) * scale - 7,
                  top: (corner.startsWith('n') ? frame.y : frame.y + frame.height) * scale - 7,
                  cursor: CURSORS[corner],
                }}
              />
            ))}
        </div>
        <div className={classes.controls}>
          <Tooltip
            content={t('crop.closer')}
            relationship="label"
          >
            <Button
              size="small"
              appearance="subtle"
              icon={<ZoomInRegular />}
              disabled={disabled || !size}
              onClick={() => zoomBy(1 / STEP)}
            />
          </Tooltip>
          <Tooltip
            content={t('crop.wider')}
            relationship="label"
          >
            <Button
              size="small"
              appearance="subtle"
              icon={<ZoomOutRegular />}
              disabled={disabled || !size}
              onClick={() => zoomBy(STEP)}
            />
          </Tooltip>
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
          <span className={classes.spacer} />
          {narrow ? (
            <Tooltip
              content={t('image.replace')}
              relationship="label"
            >
              <Button
                size="small"
                icon={<ImageAddRegular />}
                disabled={disabled}
                onClick={choose}
              />
            </Tooltip>
          ) : (
            <Button
              size="small"
              icon={<ImageAddRegular />}
              disabled={disabled}
              onClick={choose}
            >
              {t('image.replace')}
            </Button>
          )}
          <Tooltip
            content={t('image.remove')}
            relationship="label"
          >
            <Button
              size="small"
              appearance="subtle"
              className={classes.danger}
              icon={<DeleteRegular />}
              disabled={disabled}
              onClick={onRemove}
            />
          </Tooltip>
        </div>
      </>
    );
  }

  return (
    <div
      ref={rootRef}
      className={classes.root}
      onDragOver={(event) => {
        if (disabled || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(event) => {
        if (disabled) return;
        event.preventDefault();
        setDragOver(false);
        pick(event.dataTransfer.files[0]);
      }}
      onPaste={(event) => {
        const file = [...event.clipboardData.files].find(isImageFile);
        if (!file) return;
        event.preventDefault();
        pick(file);
      }}
    >
      {body}
      {image && size && (
        <Caption1
          id={hintId}
          className={blurry ? classes.warning : classes.muted}
        >
          {blurry ? t('crop.blurry') : t('crop.hint')}
        </Caption1>
      )}
      {fileInputElement}
    </div>
  );
}
