import type { ChatMessage } from '@fumblevtt/sdk';
import { showToast } from '@client/components/Toast/toast.service';
import { userAvatarProps } from '@client/utils/userAppearance';
import { Avatar, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { LockClosed12Regular } from '@fluentui/react-icons';
import type { PlayerDTO } from '@server/modules/player/model';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { audienceLabel } from '../utils/audience';
import { renderChatMarkdown } from '../utils/markdown';

const TOAST_TIMEOUT = 6000;

const useStyles = makeStyles({
  // One line: the chat has the whole message.
  excerpt: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    minWidth: 0,
  },
  text: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    '& p, & ul, & ol, & li, & blockquote, & pre': { display: 'inline', margin: 0, padding: 0 },
    '& p + p::before, & li + li::before': { content: '" "' },
    '& br': { display: 'none' },
    '& .mention': { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  },
  emote: { fontStyle: 'italic' },
  lock: { flexShrink: 0, color: tokens.colorPaletteBerryForeground2 },
});

function ChatExcerpt({ message }: { message: ChatMessage }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const label = audienceLabel(message, t);
  const html = useMemo(
    () => (message.kind === 'text' ? renderChatMarkdown(message.text) : ''),
    [message],
  );
  return (
    <span className={classes.excerpt}>
      {label !== null && (
        <LockClosed12Regular
          className={classes.lock}
          aria-label={label}
        />
      )}
      {message.kind === 'text' ? (
        <span
          className={mergeClasses(classes.text, message.emote && classes.emote)}
          // Sanitized: only formatting tags and links survive.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <span className={classes.text}>
          {message.label}: <strong>{message.total}</strong>
        </span>
      )}
    </span>
  );
}

/** A short note of a message over the content, for while the chat is hidden. */
export function showChatToast(message: ChatMessage, sender: PlayerDTO | undefined) {
  showToast({
    intent: 'info',
    toaster: 'board',
    timeout: TOAST_TIMEOUT,
    title: message.characterName ?? message.playerName,
    media: sender && (
      <Avatar
        size={20}
        {...userAvatarProps(sender)}
      />
    ),
    body: <ChatExcerpt message={message} />,
  });
}
