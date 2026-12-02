import { useAccountLogout } from '@client/api/account/useLogout';
import { useAccountProfile } from '@client/api/account/useProfile';
import { LANGUAGES } from '@client/lib/i18n';
import { DATE_FORMATS, TIME_FORMATS, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { type ThemePreference, useThemeStore } from '@client/stores/theme';
import {
  Avatar,
  Body1Strong,
  Caption1,
  Divider,
  Link as FluentLink,
  Menu,
  mergeClasses,
  MenuDivider,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle1,
} from '@fluentui/react-components';
import { AccountPermission } from '@fumblevtt/shared';
import {
  Board20Filled,
  CalendarDate20Regular,
  Clock20Regular,
  DarkTheme20Regular,
  LocalLanguage20Regular,
  ShieldPerson20Regular,
} from '@fluentui/react-icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { type ReactElement, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppHeaderStyles } from './AppHeader.styles';

const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];

export interface AppHeaderProps {
  children?: ReactNode;
  center?: ReactNode;
  actions?: ReactNode;
}

interface Account {
  name: string;
  email: string;
  permission: AccountPermission;
}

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
    // Picking an option closes only this submenu: Fluent would close the whole account menu.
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

function AccountMenuList({ isAdmin }: { isAdmin: boolean }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const { dateFormat, timeFormat, setFormat } = useDateTimeFormatStore();
  const language = LANGUAGES.find((candidate) => candidate === i18n.resolvedLanguage) ?? 'en-US';

  return (
    <MenuList>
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
      {isAdmin && (
        <>
          <MenuDivider />
          <MenuItem
            icon={<ShieldPerson20Regular />}
            onClick={() => navigate({ to: '/admin' })}
          >
            {t('header.admin')}
          </MenuItem>
        </>
      )}
    </MenuList>
  );
}

function AccountMenu({ account }: { account: Account }) {
  const { t } = useTranslation();
  const classes = useAppHeaderStyles();
  const logout = useAccountLogout();
  const isAdmin = account.permission === AccountPermission.Admin;

  return (
    <Menu positioning="below-end">
      <MenuTrigger disableButtonEnhancement>
        <button
          type="button"
          className={classes.pill}
          aria-label={account.name}
        >
          <span className={classes.pillName}>{account.name}</span>
          <Avatar
            className={classes.pillAvatar}
            name={account.name}
            color="colorful"
            size={32}
          />
        </button>
      </MenuTrigger>
      <MenuPopover className={classes.card}>
        <div className={classes.cardTop}>
          <Caption1 className={classes.cardInstance}>FumbleVTT</Caption1>
          <FluentLink
            as="button"
            onClick={() => logout.mutate()}
          >
            {t('header.logout')}
          </FluentLink>
        </div>
        <div className={classes.identity}>
          <Avatar
            name={account.name}
            color="colorful"
            size={56}
          />
          <div className={classes.identityText}>
            <Body1Strong className={classes.truncate}>{account.name}</Body1Strong>
            <Caption1 className={classes.truncate}>{account.email}</Caption1>
            <Caption1 className={classes.role}>
              {t(isAdmin ? 'header.role.admin' : 'header.role.user')}
            </Caption1>
          </div>
        </div>
        <MenuDivider />
        <AccountMenuList isAdmin={isAdmin} />
      </MenuPopover>
    </Menu>
  );
}

export function AppHeader({ children, center, actions }: AppHeaderProps) {
  const { t } = useTranslation();
  const classes = useAppHeaderStyles();
  const { data: me } = useAccountProfile();

  return (
    <header className={classes.header}>
      <div className={classes.inner}>
        <div className={mergeClasses(classes.start, center !== undefined && classes.startBalanced)}>
          <Link
            to="/"
            className={classes.brand}
            aria-label={t('header.home')}
          >
            <span
              className={classes.brandMark}
              aria-hidden
            >
              <Board20Filled />
            </span>
            <Subtitle1
              className={mergeClasses(
                classes.brandName,
                center !== undefined && classes.brandNameBalanced,
              )}
            >
              FumbleVTT
            </Subtitle1>
          </Link>

          {children && (
            <>
              <Divider
                vertical
                className={classes.divider}
              />
              <div className={classes.extra}>{children}</div>
            </>
          )}
        </div>

        {center && <div className={classes.center}>{center}</div>}

        <div className={mergeClasses(classes.actions, center !== undefined && classes.balanced)}>
          {actions}
          {me && <AccountMenu account={me} />}
        </div>
      </div>
    </header>
  );
}
