import { userAvatarProps } from '@client/utils/userAppearance';
import type { PlayerDTO } from '@server/modules/player/model';
import {
  Avatar,
  Caption1,
  Card,
  CardHeader,
  makeStyles,
  Text,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  LockClosed20Regular,
  PlugConnected20Filled,
  PlugDisconnected20Regular,
} from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';

export interface UserSelectProps {
  user: PlayerDTO;
  onClick: () => void;
}

const useStyles = makeStyles({
  card: {
    width: '100%',
    height: 'fit-content',
  },
  name: {
    display: 'block',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  caption: {
    color: tokens.colorNeutralForeground3,
  },
  status: {
    display: 'grid',
    gridTemplateColumns: '20px 20px',
    gap: tokens.spacingHorizontalS,
    alignItems: 'center',
    justifyItems: 'center',
  },
  icon: {
    display: 'flex',
  },
});

export function UserSelect({ user, onClick }: UserSelectProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  const role = t(`roles.${user.permission}`);
  return (
    <Card
      className={styles.card}
      disabled={user.isOnline}
      onClick={onClick}
      aria-label={t('userSelect.joinAs', { name: user.name })}
    >
      <CardHeader
        image={<Avatar {...userAvatarProps(user)} />}
        header={
          <Text
            weight="semibold"
            className={styles.name}
          >
            {user.name}
          </Text>
        }
        description={
          <Caption1 className={styles.caption}>
            {user.alias ? `${user.alias} · ${role}` : role}
          </Caption1>
        }
        action={
          <div className={styles.status}>
            {user.isPasswordProtected ? (
              <Tooltip
                content={t('userSelect.passwordProtected')}
                relationship="label"
              >
                <span className={styles.icon}>
                  <LockClosed20Regular />
                </span>
              </Tooltip>
            ) : (
              <span />
            )}
            <Tooltip
              content={user.isOnline ? t('userSelect.joined') : t('userSelect.notJoined')}
              relationship="label"
            >
              <span className={styles.icon}>
                {user.isOnline ? <PlugConnected20Filled /> : <PlugDisconnected20Regular />}
              </span>
            </Tooltip>
          </div>
        }
      />
    </Card>
  );
}
