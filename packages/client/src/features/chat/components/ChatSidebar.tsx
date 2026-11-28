import type { ChatMessage } from '@fumblevtt/sdk';
import { isRoomAdmin, RolePermission, WebsocketEvents } from '@fumblevtt/shared';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { Panel, PanelHeader } from '@client/components/Explorer/Explorer';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { formatDate, formatTime, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { roomUsersQueryOptions } from '@client/api/room/useRoomUsers';
import { queryClient } from '@client/lib/queryClient';
import { userAvatarProps } from '@client/utils/userAppearance';
import {
  Avatar,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Divider,
  makeStyles,
  MenuItem,
  mergeClasses,
  Spinner,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ArrowDownRegular,
  ArrowUploadRegular,
  ArrowUpRegular,
  BroomRegular,
  DeleteRegular,
  EditRegular,
} from '@fluentui/react-icons';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { isLocal, isOwnText, useChat, useChatDeletion, useLocalChat } from '../api/chat';
import { useUnreadChat } from '../stores/unread';
import { mentions } from '../utils/markdown';
import { CHAT_INPUT_ID, ChatComposer } from './ChatComposer';
import { ChatMessageView } from './ChatMessageView';

const STICK_DISTANCE = 32;
const DIVIDER_MARGIN = 12;
const NO_MESSAGES: ChatMessage[] = [];
const GROUP_MS = 5 * 60_000;

const useStyles = makeStyles({
  messages: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'scroll',
  },
  // margin-top auto keeps a short history at the bottom, next to the input.
  list: {
    position: 'relative',
    flexShrink: 0,
    width: '100%',
    margin: 0,
    marginTop: 'auto',
    padding: 0,
    listStyle: 'none',
  },
  item: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    boxSizing: 'border-box',
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    overflowWrap: 'anywhere',
  },
  divider: { marginTop: `${DIVIDER_MARGIN}px`, marginBottom: `${DIVIDER_MARGIN}px` },
  // Like the explorer's sticky folders: zero height, so it overlays the messages.
  stickyDay: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    flexShrink: 0,
    height: 0,
    pointerEvents: 'none',
  },
  stickyDivider: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    paddingTop: `${DIVIDER_MARGIN}px`,
    paddingBottom: `${DIVIDER_MARGIN}px`,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground2,
    boxShadow: `0 4px 6px -6px ${tokens.colorNeutralShadowKey}`,
  },
  spaced: { paddingTop: '12px' },
  grouped: { paddingTop: '2px' },
  private: {
    paddingLeft: tokens.spacingHorizontalS,
    borderLeft: `3px solid ${tokens.colorPaletteBerryBorderActive}`,
    backgroundColor: tokens.colorPaletteBerryBackground1,
  },
  mentioned: {
    paddingLeft: tokens.spacingHorizontalS,
    borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorBrandBackground2,
  },
  srOnly: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});

const isVisible = (element: HTMLElement) => element.offsetWidth > 0 && element.offsetHeight > 0;

const isSameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

// Grouped messages share a header, so they must share who may read them.
const audience = (message: ChatMessage) =>
  message.recipients
    ? message.recipients.map((recipient) => recipient.id).join() || 'self'
    : message.whisper
      ? 'gm'
      : '';

const audienceLabel = (message: ChatMessage, t: TFunction) => {
  if (message.recipients) {
    return message.recipients.length
      ? t('chat.whisperTo', { names: message.recipients.map((r) => r.name).join(', ') })
      : t('chat.onlyYou');
  }
  return message.whisper ? t('chat.whispered') : null;
};

const MESSAGE_SOUND = '/sounds/chat-message.ogg';
const TOAST_TIMEOUT = 6000;

export function ChatSidebar() {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const canChat = useCan(roomId)(RolePermission.Chat);
  const { data: me } = usePlayerProfile(roomId);
  const isAdmin = !!me && isRoomAdmin(me.permission);
  const { socket } = useRoomSocket();
  const messages = useChat(roomId);
  const { remove, clear } = useChatDeletion(roomId);
  const [confirmClear, setConfirmClear] = useState(false);
  const [menu, setMenu] = useState<(ContextMenuPosition & { message: ChatMessage }) | null>(null);
  const localMessages = useLocalChat((state) => state.messages);
  const setEditing = useLocalChat((state) => state.setEditing);
  const myName = me ? me.alias || me.name : '';
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const items = useMemo(() => {
    const stored = messages.data ?? NO_MESSAGES;
    return localMessages.length
      ? [...stored, ...localMessages].toSorted((a, b) => a.at - b.at)
      : stored;
  }, [messages.data, localMessages]);
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);

  const last = items.at(-1);
  const startsDay = (index: number) => {
    const previous = items[index - 1];
    const message = items[index];
    return !!message && (!previous || !isSameDay(previous.at, message.at));
  };
  const continues = (index: number) => {
    const previous = items[index - 1];
    const message = items[index];
    return (
      !!previous &&
      !!message &&
      !startsDay(index) &&
      previous.playerId === message.playerId &&
      previous.characterId === message.characterId &&
      audience(previous) === audience(message) &&
      message.at - previous.at < GROUP_MS
    );
  };
  // Only the visible messages render; long roll histories made every keystroke slow.
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    getItemKey: (index) => items[index]?.id ?? index,
    paddingEnd: 12,
    scrollPaddingEnd: 12,
  });
  // shortcut: "Today" is the day the chat mounted, so it stays until a reload after midnight.
  const [mountedAt] = useState(Date.now);
  const dayLabel = (at: number) =>
    isSameDay(at, mountedAt) ? t('chat.today') : formatDate(at, dateFormat);
  const scrollOffset = virtualizer.scrollOffset ?? 0;
  // Laid out like a row's divider, so it takes over exactly as the row reaches the top.
  const topRow = virtualizer.getVirtualItems().findLast((row) => row.start < scrollOffset);
  const stickyMessage = topRow && items[topRow.index];
  const totalSize = virtualizer.getTotalSize();
  // A sheet may follow up only on a character's newest roll, so an old failure cannot be re-rolled.
  const newestRolls = useMemo(() => {
    const newest = new Map<string, string>();
    for (const message of items) {
      if (message.kind === 'roll' && message.characterId)
        newest.set(message.characterId, message.id);
    }
    return new Set(newest.values());
  }, [items]);

  // From the chat's own size: the drawer may show it without naming it active.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setShown(isVisible(element)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const markRead = () => {
      if (shown && !document.hidden) useUnreadChat.setState({ count: 0 });
    };
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [shown]);
  // Follows new and late-growing rows (a sheet's roll) unless scrolled up; hidden, it has no size.
  useEffect(() => {
    if (!shown) {
      stickToEnd.current = true;
      return;
    }
    if (stickToEnd.current && items.length > 0) {
      virtualizer.scrollToIndex(items.length - 1, { align: 'end' });
    }
  }, [shown, items.length, totalSize, virtualizer]);

  // The chat stays mounted while hidden; messages then show as toasts instead.
  const myId = me?.id;
  useEffect(() => {
    const sound = new Audio(MESSAGE_SOUND);
    sound.volume = 0.5;
    const onMessage = (message: ChatMessage) => {
      if (!document.hidden && scrollRef.current && isVisible(scrollRef.current)) return;
      const own = message.playerId === myId;
      // Own text was written in the chat; own rolls from a sheet still show their result.
      if (own && message.kind === 'text') return;
      if (!own) {
        useUnreadChat.setState((state) => ({ count: state.count + 1 }));
        sound.currentTime = 0;
        void sound.play().catch(() => undefined);
      }
      const sender = queryClient
        .getQueryData(roomUsersQueryOptions(roomId).queryKey)
        ?.find((user) => user.id === message.playerId);
      // Who rolled for a character, and who may read it, under the name.
      const subtitle = [
        message.characterName ? message.playerName : null,
        audienceLabel(message, t),
      ].filter(Boolean);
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
        titleAction: (
          <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>
            {formatTime(message.at, useDateTimeFormatStore.getState().timeFormat)}
          </Caption1>
        ),
        subtitle: subtitle.length ? subtitle.join(' · ') : undefined,
        body: (
          <ChatMessageView
            message={message}
            grouped
          />
        ),
      });
    };
    socket.on(WebsocketEvents.CHAT_MESSAGE, onMessage);
    return () => {
      socket.off(WebsocketEvents.CHAT_MESSAGE, onMessage);
    };
  }, [socket, myId, roomId, t]);

  const deleteMessage = (message: ChatMessage) => {
    if (isLocal(message)) {
      useLocalChat.getState().remove(message.id);
      return;
    }
    remove.mutate(message.id, {
      onError: (error) =>
        showToast({ intent: 'error', title: t('chat.deleteFailed'), text: error.message }),
    });
  };

  return (
    <Panel aria-label={t('chat.title')}>
      <PanelHeader
        title={t('chat.title')}
        actions={
          <>
            <IconAction
              label={t('chat.toTop')}
              icon={<ArrowUploadRegular />}
              onClick={() => virtualizer.scrollToIndex(0, { align: 'start' })}
            />
            <IconAction
              label={t('chat.toBottom')}
              icon={<ArrowDownloadRegular />}
              onClick={() => virtualizer.scrollToIndex(items.length - 1, { align: 'end' })}
            />
            {isAdmin && (
              <IconAction
                label={t('chat.clear')}
                icon={<BroomRegular />}
                onClick={() => setConfirmClear(true)}
              />
            )}
          </>
        }
      />
      <div
        ref={scrollRef}
        className={classes.messages}
        data-selectable
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          stickToEnd.current = scrollHeight - scrollTop - clientHeight < STICK_DISTANCE;
        }}
      >
        {messages.isPending && (
          <Spinner
            className="p-3"
            size="small"
          />
        )}
        {messages.isError && <Caption1 className="p-3">{messages.error.message}</Caption1>}
        {stickyMessage && (
          <div
            className={classes.stickyDay}
            aria-hidden
          >
            <div className={classes.stickyDivider}>
              <Divider>{dayLabel(stickyMessage.at)}</Divider>
            </div>
          </div>
        )}
        <ol
          className={classes.list}
          style={{ height: totalSize }}
        >
          {virtualizer.getVirtualItems().map((row) => {
            const message = items[row.index];
            if (!message) return null;
            const grouped = continues(row.index);
            const label = audienceLabel(message, t);
            const mentioned =
              !!myName &&
              message.kind === 'text' &&
              message.playerId !== me?.id &&
              mentions(message.text, myName);
            return (
              <li
                key={row.key}
                ref={virtualizer.measureElement}
                data-index={row.index}
                aria-posinset={row.index + 1}
                aria-setsize={items.length}
                className={mergeClasses(
                  classes.item,
                  row.index > 0 && (grouped ? classes.grouped : classes.spaced),
                )}
                style={{ transform: `translateY(${row.start}px)` }}
                onContextMenu={(event) => {
                  if (!isAdmin && !isOwnText(message, me?.id) && !isLocal(message)) return;
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, message });
                }}
              >
                {/* The first message of each day carries its day's divider, so the virtualizer measures both. */}
                {startsDay(row.index) && (
                  <Divider className={classes.divider}>{dayLabel(message.at)}</Divider>
                )}
                <div
                  className={mergeClasses(
                    label !== null && classes.private,
                    mentioned && classes.mentioned,
                  )}
                >
                  {label !== null && !grouped && <Caption1 italic>{label}</Caption1>}
                  <ChatMessageView
                    message={message}
                    newest={newestRolls.has(message.id)}
                    grouped={grouped}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      {/* Rows come and go while scrolling, so only the newest message is announced. */}
      <div
        className={classes.srOnly}
        aria-live="polite"
      >
        {last && <ChatMessageView message={last} />}
      </div>
      <ContextMenu
        position={menu}
        onClose={() => setMenu(null)}
      >
        {menu && isOwnText(menu.message, me?.id) && menu.message.kind === 'text' && (
          <MenuItem
            icon={<EditRegular />}
            onClick={() => {
              if (menu.message.kind === 'text') setEditing(menu.message);
              // After the menu has closed and handed back the focus.
              requestAnimationFrame(() => document.getElementById(CHAT_INPUT_ID)?.focus());
            }}
          >
            {t('chat.edit')}
          </MenuItem>
        )}
        <MenuItem
          icon={<DeleteRegular />}
          onClick={() => {
            if (menu) deleteMessage(menu.message);
          }}
        >
          {t('chat.delete')}
        </MenuItem>
      </ContextMenu>
      <Dialog
        open={confirmClear}
        onOpenChange={(_, data) => setConfirmClear(data.open)}
      >
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{t('chat.clearTitle')}</DialogTitle>
            <DialogContent>{t('chat.clearBody')}</DialogContent>
            <DialogActions>
              <Button
                appearance="primary"
                disabled={clear.isPending}
                onClick={() =>
                  clear.mutate(undefined, {
                    onSuccess: () => setConfirmClear(false),
                    onError: (error) =>
                      showToast({
                        intent: 'error',
                        title: t('chat.clearFailed'),
                        text: error.message,
                      }),
                  })
                }
              >
                {t('chat.clear')}
              </Button>
              <Button
                appearance="secondary"
                onClick={() => setConfirmClear(false)}
              >
                {t('common.cancel')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      {canChat && <ChatComposer />}
    </Panel>
  );
}
