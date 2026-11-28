import { useAccountLogout } from '@client/api/account/useLogout';
import { useAccountProfile } from '@client/api/account/useProfile';
import {
  Avatar,
  Button,
  Divider,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle1,
} from '@fluentui/react-components';
import { AccountPermission } from '@fumblevtt/shared';
import {
  Board20Filled,
  Settings20Regular,
  ShieldPerson20Regular,
  SignOut20Regular,
} from '@fluentui/react-icons';
import { Link, useNavigate } from '@tanstack/react-router';
import type React from 'react';
import { useTranslation } from 'react-i18next';
import { useAppHeaderStyles } from './AppHeader.styles';

export interface AppHeaderProps {
  children?: React.ReactNode;
  actions?: React.ReactNode;
}

export function AppHeader({ children, actions }: AppHeaderProps) {
  const { t } = useTranslation();
  const classes = useAppHeaderStyles();
  const { data: me } = useAccountProfile();
  const logout = useAccountLogout();
  const navigate = useNavigate();

  return (
    <header className={classes.header}>
      <div className={classes.inner}>
        <div className={classes.start}>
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
            <Subtitle1 className={classes.brandName}>FumbleVTT</Subtitle1>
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

        <div className={classes.actions}>
          {actions}
          {me && (
            <Menu positioning="below-end">
              <MenuTrigger disableButtonEnhancement>
                <Button
                  appearance="subtle"
                  icon={
                    <Avatar
                      name={me.name}
                      color="colorful"
                      size={24}
                    />
                  }
                >
                  <span className={classes.accountName}>{me.name}</span>
                </Button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {me.permission === AccountPermission.Admin && (
                    <MenuItem
                      icon={<ShieldPerson20Regular />}
                      onClick={() => navigate({ to: '/admin' })}
                    >
                      {t('header.admin')}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={<Settings20Regular />}
                    onClick={() => navigate({ to: '/settings' })}
                  >
                    {t('header.settings')}
                  </MenuItem>
                  <MenuItem
                    icon={<SignOut20Regular />}
                    onClick={() => logout.mutate()}
                  >
                    {t('header.logout')}
                  </MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
          )}
        </div>
      </div>
    </header>
  );
}
