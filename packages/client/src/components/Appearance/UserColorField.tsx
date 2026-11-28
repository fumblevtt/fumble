import { type Hsv, hsvToRgb, rgbToHsv } from '@client/utils/userAppearance';
import {
  COLOR_FORMATS,
  type ColorFormat,
  formatColor,
  parseColor,
  type Rgb,
} from '@fumblevtt/shared';
import {
  Button,
  ColorArea,
  ColorPicker,
  ColorSlider,
  Input,
  makeStyles,
  mergeClasses,
  shorthands,
  Tab,
  TabList,
  tokens,
} from '@fluentui/react-components';
import {
  BrightnessHighRegular,
  ChevronDownRegular,
  ColorRegular,
  NumberSymbolRegular,
} from '@fluentui/react-icons';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  trigger: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    minHeight: '32px',
    boxSizing: 'border-box',
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderBottomColor: tokens.colorNeutralStrokeAccessible,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    cursor: 'pointer',
    ':hover': { ...shorthands.borderColor(tokens.colorNeutralStroke1Hover) },
    ':focus-visible': { outline: `2px solid ${tokens.colorStrokeFocus2}` },
    ':disabled': { cursor: 'not-allowed', color: tokens.colorNeutralForegroundDisabled },
  },
  swatch: {
    width: '20px',
    height: '20px',
    flexShrink: 0,
    borderRadius: tokens.borderRadiusCircular,
    boxShadow: `inset 0 0 0 1px ${tokens.colorNeutralStroke1}`,
  },
  code: { flex: 1, textAlign: 'start', fontFamily: tokens.fontFamilyMonospace },
  chevron: {
    fontSize: '16px',
    color: tokens.colorNeutralForeground3,
    transitionProperty: 'transform',
    transitionDuration: tokens.durationFaster,
  },
  chevronOpen: { transform: 'rotate(180deg)' },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  area: { width: '100%', height: '140px', minWidth: 0, minHeight: '140px' },
  codeRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  codeInput: { flex: 1, minWidth: 0, fontFamily: tokens.fontFamilyMonospace },
  reset: { alignSelf: 'flex-start' },
});

type PickerState = {
  format: ColorFormat;
  input: string;
  hsv: Hsv;
};

export interface UserColorFieldProps {
  color: string | null;
  defaultRgb: Rgb;
  onChange: (color: string | null) => void;
  disabled?: boolean;
}

const FORMAT_ICONS: Record<ColorFormat, React.ReactElement> = {
  hex: <NumberSymbolRegular />,
  rgb: <ColorRegular />,
  hsl: <BrightnessHighRegular />,
};

export function UserColorField({
  color,
  defaultRgb,
  onChange,
  disabled = false,
}: UserColorFieldProps) {
  const classes = useStyles();
  const { t } = useTranslation();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<PickerState>(() => {
    const chosen = parseColor(color);
    return {
      format: chosen?.format ?? 'hex',
      input: chosen?.value ?? '',
      hsv: rgbToHsv(chosen?.rgb ?? defaultRgb),
    };
  });

  const chosen = parseColor(color);
  const shownRgb = chosen?.rgb ?? defaultRgb;

  const reset = () => {
    setPicker({
      format: picker.format,
      hsv: rgbToHsv(defaultRgb),
      input: formatColor(defaultRgb, picker.format),
    });
    onChange(null);
  };

  const toggle = () => {
    if (!open && color === null) {
      setPicker({
        ...picker,
        hsv: rgbToHsv(shownRgb),
        input: formatColor(shownRgb, picker.format),
      });
    }
    setOpen(!open);
  };

  const setHsv = (hsv: Hsv) => {
    const next = formatColor(hsvToRgb(hsv), picker.format);
    setPicker({ ...picker, hsv, input: next });
    onChange(next);
  };

  const setFormat = (format: ColorFormat) => {
    const written = formatColor(shownRgb, format);
    setPicker({ ...picker, format, input: written });
    if (color !== null) onChange(written);
  };

  const setInput = (input: string) => {
    const parsed = parseColor(/^[0-9a-f]{6}$/i.test(input) ? `#${input}` : input);
    if (!parsed) {
      setPicker({ ...picker, input });
      return;
    }
    setPicker({ input, format: parsed.format, hsv: rgbToHsv(parsed.rgb) });
    onChange(parsed.value);
  };

  return (
    <div className={classes.root}>
      <button
        type="button"
        className={classes.trigger}
        disabled={disabled}
        aria-label={t('settings.color.change')}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
      >
        <span
          className={classes.swatch}
          style={{ backgroundColor: formatColor(shownRgb, 'hex') }}
        />
        <span className={classes.code}>{color ?? formatColor(shownRgb, picker.format)}</span>
        <ChevronDownRegular
          className={mergeClasses(classes.chevron, open && classes.chevronOpen)}
        />
      </button>
      {open && !disabled && (
        <div
          id={panelId}
          className={classes.panel}
          role="group"
          aria-label={t('settings.color.label')}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            setOpen(false);
          }}
        >
          <ColorPicker
            color={picker.hsv}
            onColorChange={(_, data) => setHsv(data.color)}
          >
            <ColorArea
              className={classes.area}
              aria-label={t('settings.color.area')}
            />
            <ColorSlider aria-label={t('settings.color.hue')} />
          </ColorPicker>
          <div className={classes.codeRow}>
            <TabList
              size="small"
              selectedValue={picker.format}
              onTabSelect={(_, data) => {
                const format = COLOR_FORMATS.find((format) => format === data.value);
                if (format) setFormat(format);
              }}
              aria-label={t('settings.color.format')}
            >
              {COLOR_FORMATS.map((format) => (
                <Tab
                  key={format}
                  value={format}
                  icon={FORMAT_ICONS[format]}
                >
                  {format.toUpperCase()}
                </Tab>
              ))}
            </TabList>
            <Input
              className={classes.codeInput}
              size="small"
              aria-label={t('settings.color.code')}
              value={picker.input}
              onChange={(_, data) => setInput(data.value.trim())}
            />
          </div>
          <Button
            className={classes.reset}
            size="small"
            appearance="subtle"
            disabled={color === null}
            onClick={reset}
          >
            {t('settings.color.useFromName')}
          </Button>
        </div>
      )}
    </div>
  );
}
