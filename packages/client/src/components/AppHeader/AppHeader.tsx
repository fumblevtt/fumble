import { useAccountLogout } from '@client/api/account/useLogout';
import { useAccountProfile } from '@client/api/account/useProfile';
import { AccountDialog } from '@client/components/Account/AccountDialog';
import { PreferenceMenuItems } from '@client/components/Account/PreferenceMenuItems';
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
  MenuList,
  MenuPopover,
  MenuTrigger,
  Subtitle1,
} from '@fluentui/react-components';
import { AccountPermission } from '@fumblevtt/shared';
import {
  Board20Filled,
  PersonSettings20Regular,
  ShieldPerson20Regular,
} from '@fluentui/react-icons';
import { Link, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppHeaderStyles } from './AppHeader.styles';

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

function AccountMenuList({
  isAdmin,
  onEditAccount,
}: {
  isAdmin: boolean;
  onEditAccount: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <MenuList>
      <PreferenceMenuItems />
      <MenuDivider />
      <MenuItem
        icon={<PersonSettings20Regular />}
        onClick={onEditAccount}
      >
        {t('account.edit')}
      </MenuItem>
      {isAdmin && (
        <MenuItem
          icon={<ShieldPerson20Regular />}
          onClick={() => navigate({ to: '/admin' })}
        >
          {t('header.admin')}
        </MenuItem>
      )}
    </MenuList>
  );
}

function AccountMenu({ account }: { account: Account }) {
  const { t } = useTranslation();
  const classes = useAppHeaderStyles();
  const logout = useAccountLogout();
  const isAdmin = account.permission === AccountPermission.Admin;
  const [editing, setEditing] = useState(false);

  return (
    <>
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
          <AccountMenuList
            isAdmin={isAdmin}
            onEditAccount={() => setEditing(true)}
          />
        </MenuPopover>
      </Menu>
      <AccountDialog
        open={editing}
        onClose={() => setEditing(false)}
      />
    </>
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
