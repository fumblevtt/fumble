import { Button, Caption1, Input } from '@fluentui/react-components';
import type { PlayerDTO } from '@server/modules/player/model';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRoomJoinStyles } from './RoomJoin.styles';

export interface JoinPasswordInlineProps {
  user: PlayerDTO;
  roomName: string;
  onJoin: (password: string) => Promise<void>;
  onCancel: () => void;
}

export function JoinPasswordInline({ user, roomName, onJoin, onCancel }: JoinPasswordInlineProps) {
  const { t } = useTranslation();
  const classes = useRoomJoinStyles();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const errorId = useId();

  return (
    <form
      method="post"
      className={classes.inlinePassword}
      aria-label={t('join.passwordDialog.title', { name: user.name })}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isJoining) onCancel();
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!password || isJoining) return;
        setIsJoining(true);
        setError(null);
        try {
          await onJoin(password);
        } catch (joinError) {
          setError(joinError instanceof Error ? joinError.message : t('join.error.failed'));
          setIsJoining(false);
        }
      }}
    >
      <input
        className={classes.visuallyHidden}
        type="text"
        name="username"
        autoComplete="username"
        value={`${user.name} · ${roomName}`}
        readOnly
        tabIndex={-1}
        aria-hidden
      />
      <div className={classes.inlinePasswordRow}>
        <Input
          name="password"
          className={classes.inlinePasswordInput}
          appearance="filled-darker"
          size="large"
          type="password"
          autoFocus
          autoComplete="current-password"
          placeholder={t('join.passwordFor', { name: user.name })}
          aria-label={t('join.passwordFor', { name: user.name })}
          aria-describedby={error ? errorId : undefined}
          value={password}
          onChange={(_event, data) => setPassword(data.value)}
        />
        <Button
          type="submit"
          appearance="primary"
          size="large"
          shape="circular"
          disabled={!password || isJoining}
        >
          {isJoining ? t('join.passwordDialog.joining') : t('join.passwordDialog.join')}
        </Button>
      </div>
      {error && (
        <Caption1
          id={errorId}
          role="alert"
          className={classes.inlinePasswordError}
        >
          {error}
        </Caption1>
      )}
      <Button
        appearance="transparent"
        size="small"
        disabled={isJoining}
        onClick={onCancel}
      >
        {t('common.cancel')}
      </Button>
    </form>
  );
}
