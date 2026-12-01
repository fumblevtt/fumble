import type { ChatMessage } from '@fumblevtt/sdk';
import type { TFunction } from 'i18next';

// Grouped messages share a header, so they must share who may read them.
export const audience = (message: ChatMessage) =>
  message.recipients
    ? message.recipients.map((recipient) => recipient.id).join() || 'self'
    : message.whisper
      ? 'gm'
      : '';

export const audienceLabel = (message: ChatMessage, t: TFunction) => {
  if (message.recipients) {
    return message.recipients.length
      ? t('chat.whisperTo', { names: message.recipients.map((r) => r.name).join(', ') })
      : t('chat.onlyYou');
  }
  return message.whisper ? t('chat.whispered') : null;
};
