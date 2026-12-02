import { LANGUAGES } from '@client/lib/i18n';
import { DATE_FORMATS, TIME_FORMATS, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { type ThemePreference, useThemeStore } from '@client/stores/theme';
import {
  Menu,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
} from '@fluentui/react-components';
import {
  CalendarDate20Regular,
  Clock20Regular,
  DarkTheme20Regular,
  LocalLanguage20Regular,
} from '@fluentui/react-icons';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];

interface ChoiceMenuProps<T extends string> {
  name: string;
  label: string;
  icon: ReactElement;
  value: T;
  options: readonly T[];
  optionLabel: (option: T) => string;
  onChange: (option: T) => void;
}

function ChoiceMenu<T extends string>({
  name,
  label,
  icon,
  value,
  options,
  optionLabel,
  onChange,
}: ChoiceMenuProps<T>) {
  const [open, setOpen] = useState(false);
  return (
    // Picking an option closes only this submenu: Fluent would close the whole menu.
    <Menu
      open={open}
      onOpenChange={(_, data) => setOpen(data.open)}
      persistOnItemClick
      checkedValues={{ [name]: [value] }}
      onCheckedValueChange={(_, { checkedItems }) => {
        const picked = options.find((option) => option === checkedItems[0]);
        if (picked) onChange(picked);
        setOpen(false);
      }}
    >
      <MenuTrigger disableButtonEnhancement>
        <MenuItem
          icon={icon}
          secondaryContent={optionLabel(value)}
        >
          {label}
        </MenuItem>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {options.map((option) => (
            <MenuItemRadio
              key={option}
              name={name}
              value={option}
            >
              {optionLabel(option)}
            </MenuItemRadio>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/** Theme, language, date and time format: applied at once, in the lobby and in rooms alike. */
export function PreferenceMenuItems() {
  const { t, i18n } = useTranslation();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const { dateFormat, timeFormat, setFormat } = useDateTimeFormatStore();
  const language = LANGUAGES.find((candidate) => candidate === i18n.resolvedLanguage) ?? 'en-US';

  return (
    <>
      <ChoiceMenu
        name="theme"
        label={t('settings.theme.label')}
        icon={<DarkTheme20Regular />}
        value={theme}
        options={THEMES}
        optionLabel={(option) => t(`settings.theme.${option}`)}
        onChange={setTheme}
      />
      <ChoiceMenu
        name="language"
        label={t('settings.language.label')}
        icon={<LocalLanguage20Regular />}
        value={language}
        options={LANGUAGES}
        optionLabel={(option) => t(`settings.language.${option}`)}
        onChange={(option) => void i18n.changeLanguage(option)}
      />
      <ChoiceMenu
        name="dateFormat"
        label={t('settings.dateFormat.label')}
        icon={<CalendarDate20Regular />}
        value={dateFormat}
        options={DATE_FORMATS}
        optionLabel={(option) => option.toUpperCase()}
        onChange={(option) => setFormat({ dateFormat: option })}
      />
      <ChoiceMenu
        name="timeFormat"
        label={t('settings.timeFormat.label')}
        icon={<Clock20Regular />}
        value={timeFormat}
        options={TIME_FORMATS}
        optionLabel={(option) => t(`settings.timeFormat.${option}`)}
        onChange={(option) => setFormat({ timeFormat: option })}
      />
    </>
  );
}
