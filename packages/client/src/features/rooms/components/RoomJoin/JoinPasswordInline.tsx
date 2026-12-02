import { Button, Caption1, Input, Spinner } from '@fluentui/react-components';
import type { PlayerDTO } from '@server/modules/player/model';
import { useId, useRef, useState } from 'react';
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
  const input = useRef<HTMLInputElement>(null);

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
          // Ready for the next try, without deleting a wrong password character by character.
          setPassword('');
          input.current?.focus();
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
        <div className={classes.inlinePasswordField}>
          <Input
            ref={input}
            name="password"
            className={classes.inlinePasswordInput}
            appearance="filled-darker"
            size="large"
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder={t('join.passwordFor', { name: user.name })}
            aria-label={t('join.passwordFor', { name: user.name })}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            value={password}
            onChange={(_event, data) => {
              setPassword(data.value);
              setError(null);
            }}
          />
          {/* Always rendered, so a message neither moves the layout nor misses the live region. */}
          <Caption1
            id={errorId}
            role="alert"
            className={classes.inlinePasswordError}
          >
            {error}
          </Caption1>
        </div>
        <Button
          type="submit"
          appearance="primary"
          size="large"
          shape="circular"
          // The label stays: a changing width would shift the row while joining.
          icon={isJoining ? <Spinner size="tiny" /> : undefined}
          aria-label={isJoining ? t('join.passwordDialog.joining') : undefined}
          disabled={!password || isJoining}
        >
          {t('join.passwordDialog.join')}
        </Button>
        <Button
          appearance="subtle"
          size="large"
          shape="circular"
          disabled={isJoining}
          onClick={onCancel}
        >
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
