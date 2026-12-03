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
  Body1,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  mergeClasses,
  Spinner,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowDownRegular,
  BroomRegular,
  ChatRegular,
  ChevronDoubleUpRegular,
  DeleteRegular,
  EditRegular,
  MoreHorizontalRegular,
} from '@fluentui/react-icons';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isLocal,
  isOwnText,
  useChat,
  useChatDeletion,
  useDeliver,
  useLocalChat,
} from '../api/chat';
import { useUnreadChat } from '../stores/unread';
import { audience, audienceLabel } from '../utils/audience';
import { mentions } from '../utils/markdown';
import { CHAT_INPUT_ID, ChatComposer } from './ChatComposer';
import { ChatMessageView } from './ChatMessageView';

const STICK_DISTANCE = 32;
const DIVIDER_MARGIN = 12;
const NO_MESSAGES: ChatMessage[] = [];
const GROUP_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
// Wide enough for the time in the gutter: "21:46" or "12:35 PM".
const GUTTER = { '24h': 36, '12h': 54 } as const;
const ENTER_ANIMATION: Keyframe[] = [
  { opacity: 0, transform: 'translateY(6px)' },
  { opacity: 1, transform: 'none' },
];

const useStyles = makeStyles({
  // Holds the scroll area and the "new messages" button floating over it.
  viewport: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
  },
  messages: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
    scrollbarWidth: 'thin',
    // Rows keep their width whether or not the scrollbar shows.
    scrollbarGutter: 'stable',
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
    paddingLeft: tokens.spacingHorizontalXS,
    paddingRight: tokens.spacingHorizontalXS,
    overflowWrap: 'anywhere',
  },
  spaced: { paddingTop: tokens.spacingVerticalSNudge },
  // Like Discord's compact mode: the time in a gutter, shown on hover for a group's later messages.
  row: {
    position: 'relative',
    display: 'grid',
    columnGap: tokens.spacingHorizontalS,
    padding: `2px ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover },
    '&:hover .chat-row-actions, &:focus-within .chat-row-actions': { opacity: 1 },
    '&:hover .chat-row-time': { opacity: 1 },
  },
  // As tall as the message's first line, so both share a baseline.
  gutterTime: {
    alignSelf: 'start',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase300,
    textAlign: 'right',
    whiteSpace: 'nowrap',
  },
  hiddenTime: { opacity: 0 },
  // Above the message, half over the one before, so it never covers the text it acts on.
  actions: {
    position: 'absolute',
    top: 0,
    // Its bottom just inside the row's top padding, whatever its height.
    transform: 'translateY(calc(-100% + 4px))',
    right: tokens.spacingHorizontalS,
    zIndex: 1,
    display: 'flex',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
    opacity: 0,
  },
  // A whisper reads as set apart from the public conversation.
  private: {
    backgroundColor: tokens.colorPaletteBerryBackground1,
    ':hover': { backgroundColor: tokens.colorPaletteBerryBackground2 },
  },
  mentioned: {
    backgroundColor: tokens.colorBrandBackground2,
    boxShadow: `inset 3px 0 0 ${tokens.colorBrandStroke1}`,
    ':hover': { backgroundColor: tokens.colorBrandBackground2Hover },
  },
  // A thin line with the day in its middle.
  dayDivider: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    marginTop: `${DIVIDER_MARGIN}px`,
    marginBottom: `${DIVIDER_MARGIN}px`,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase200,
    '::before': {
      content: '""',
      flex: 1,
      height: '1px',
      backgroundColor: tokens.colorNeutralStroke2,
    },
    '::after': {
      content: '""',
      flex: 1,
      height: '1px',
      backgroundColor: tokens.colorNeutralStroke2,
    },
  },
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
    paddingLeft: tokens.spacingHorizontalXS,
    paddingRight: tokens.spacingHorizontalXS,
    backgroundColor: tokens.colorNeutralBackground2,
    boxShadow: `0 4px 6px -6px ${tokens.colorNeutralShadowKey}`,
  },
  jump: {
    position: 'absolute',
    bottom: tokens.spacingVerticalS,
    left: '50%',
    zIndex: 2,
    transform: 'translateX(-50%)',
    boxShadow: tokens.shadow8,
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalXS,
    flex: 1,
    padding: tokens.spacingHorizontalL,
    color: tokens.colorNeutralForeground3,
    textAlign: 'center',
  },
  emptyIcon: {
    display: 'grid',
    placeItems: 'center',
    width: '48px',
    height: '48px',
    marginBottom: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: '24px',
  },
  emptyTitle: { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: tokens.spacingHorizontalSNudge,
    marginTop: tokens.spacingVerticalS,
  },
  chip: { fontFamily: tokens.fontFamilyMonospace },
  jumpLabel: { whiteSpace: 'nowrap' },
  mentionChip: {
    display: 'inline-flex',
    alignItems: 'center',
    height: '16px',
    marginLeft: tokens.spacingHorizontalXS,
    padding: '0 6px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase100,
    fontWeight: tokens.fontWeightBold,
    whiteSpace: 'nowrap',
  },
  banner: { flexShrink: 0, borderRadius: 0 },
  pending: { opacity: 0.6 },
  failed: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalXS,
    gridColumn: '2',
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
  },
  delivery: {
    gridColumn: '2',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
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

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

function DayDivider({ label }: { label: string }) {
  const classes = useStyles();
  return <div className={classes.dayDivider}>{label}</div>;
}

const MESSAGE_SOUND = '/sounds/chat-message.ogg';
const CHIPS = ['/r 1d20', '/me ', '@', '/help'];
const TOAST_TIMEOUT = 6000;

export function ChatSidebar() {
  const { t, i18n } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const canChat = useCan(roomId)(RolePermission.Chat);
  const { data: me } = usePlayerProfile(roomId);
  const isAdmin = !!me && isRoomAdmin(me.permission);
  const { socket, status } = useRoomSocket();
  const messages = useChat(roomId);
  const deliver = useDeliver();
  const delivery = useLocalChat((state) => state.delivery);
  const requestPrefill = useLocalChat((state) => state.requestPrefill);
  const { remove, clear } = useChatDeletion(roomId);
  const [confirmClear, setConfirmClear] = useState(false);
  const [menu, setMenu] = useState<(ContextMenuPosition & { message: ChatMessage }) | null>(null);
  const localMessages = useLocalChat((state) => state.messages);
  const setEditing = useLocalChat((state) => state.setEditing);
  const myName = me ? me.alias || me.name : '';
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  // How many messages there were when the reader scrolled up; null while at the end.
  const [awayAt, setAwayAt] = useState<number | null>(null);
  const animated = useRef(new Set<string>());
  const items = useMemo(() => {
    const stored = messages.data ?? NO_MESSAGES;
    return localMessages.length
      ? [...stored, ...localMessages].toSorted((a, b) => a.at - b.at)
      : stored;
  }, [messages.data, localMessages]);
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);
  const timeFormat = useDateTimeFormatStore((state) => state.timeFormat);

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
    // Room above the first message for its toolbar.
    paddingStart: 16,
    paddingEnd: 12,
    scrollPaddingEnd: 12,
  });
  // shortcut: "Today" is the day the chat mounted, so it stays until a reload after midnight.
  const [mountedAt] = useState(Date.now);
  const dayLabel = (at: number) => {
    // Rounded, as a day around a daylight saving change is an hour short or long.
    const days = Math.round((startOfDay(mountedAt) - startOfDay(at)) / DAY_MS);
    if (days === 0) return t('chat.today');
    if (days === 1) return t('chat.yesterday');
    if (days > 1 && days < 7) {
      return new Date(at).toLocaleDateString(i18n.resolvedLanguage, { weekday: 'long' });
    }
    return formatDate(at, dateFormat);
  };
  // Only messages that arrive while the chat is open slide in, and each only once.
  const enter = (message: ChatMessage) => (element: HTMLDivElement | null) => {
    if (!element || message.at <= mountedAt || animated.current.has(message.id)) return;
    animated.current.add(message.id);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.animate(ENTER_ANIMATION, { duration: 180, easing: 'ease-out' });
  };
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

  const scrollToEnd = () => {
    stickToEnd.current = true;
    virtualizer.scrollToIndex(items.length - 1, { align: 'end' });
  };
  const canDelete = (message: ChatMessage) =>
    isAdmin || isOwnText(message, me?.id) || isLocal(message);
  const startEdit = (message: ChatMessage) => {
    if (message.kind === 'text') setEditing(message);
    // After a menu has closed and handed back the focus.
    requestAnimationFrame(() => document.getElementById(CHAT_INPUT_ID)?.focus());
  };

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

  const newCount =
    awayAt === null
      ? 0
      : items.slice(awayAt).filter((message) => message.playerId !== me?.id).length;
  const newMentions =
    awayAt === null || !myName
      ? 0
      : items
          .slice(awayAt)
          .filter(
            (message) =>
              message.kind === 'text' &&
              message.playerId !== me?.id &&
              mentions(message.text, myName),
          ).length;

  return (
    <Panel aria-label={t('chat.title')}>
      <PanelHeader
        title={t('chat.title')}
        actions={
          <>
            <IconAction
              label={t('chat.toTop')}
              icon={<ChevronDoubleUpRegular />}
              onClick={() => virtualizer.scrollToIndex(0, { align: 'start' })}
            />
            {isAdmin && (
              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Tooltip
                    content={t('chat.more')}
                    relationship="label"
                  >
                    <Button
                      appearance="subtle"
                      size="small"
                      icon={<MoreHorizontalRegular />}
                    />
                  </Tooltip>
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    <MenuItem
                      icon={<BroomRegular />}
                      onClick={() => setConfirmClear(true)}
                    >
                      {t('chat.clear')}
                    </MenuItem>
                  </MenuList>
                </MenuPopover>
              </Menu>
            )}
          </>
        }
      />
      {status === 'reconnecting' && (
        <MessageBar
          className={classes.banner}
          intent="warning"
          layout="multiline"
        >
          <MessageBarBody>{t('chat.reconnecting')}</MessageBarBody>
        </MessageBar>
      )}
      <div className={classes.viewport}>
        <div
          ref={scrollRef}
          className={classes.messages}
          data-selectable
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
            const atEnd = scrollHeight - scrollTop - clientHeight < STICK_DISTANCE;
            stickToEnd.current = atEnd;
            setAwayAt((current) => (atEnd ? null : (current ?? items.length)));
          }}
        >
          {messages.isPending && (
            <Spinner
              className="p-3"
              size="small"
            />
          )}
          {messages.isError && <Caption1 className="p-3">{messages.error.message}</Caption1>}
          {messages.isSuccess && items.length === 0 && (
            <div className={classes.empty}>
              <span
                className={classes.emptyIcon}
                aria-hidden
              >
                <ChatRegular />
              </span>
              <Body1 className={classes.emptyTitle}>{t('chat.empty')}</Body1>
              <Caption1>{t('chat.emptyHint')}</Caption1>
              {canChat && (
                <div className={classes.chips}>
                  {CHIPS.map((chip) => (
                    <Button
                      key={chip}
                      className={classes.chip}
                      shape="circular"
                      size="small"
                      onClick={() => {
                        requestPrefill(chip);
                        requestAnimationFrame(() => {
                          const input = document.getElementById(CHAT_INPUT_ID);
                          if (!(input instanceof HTMLTextAreaElement)) return;
                          input.focus();
                          input.setSelectionRange(chip.length, chip.length);
                        });
                      }}
                    >
                      {chip}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}
          {stickyMessage && (
            <div
              className={classes.stickyDay}
              aria-hidden
            >
              <div className={classes.stickyDivider}>
                <DayDivider label={dayLabel(stickyMessage.at)} />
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
              const mentioned =
                !!myName &&
                message.kind === 'text' &&
                message.playerId !== me?.id &&
                mentions(message.text, myName);
              const editable = isOwnText(message, me?.id) && message.kind === 'text';
              const deletable = canDelete(message);
              const failure = delivery[message.id];
              return (
                <li
                  key={row.key}
                  ref={virtualizer.measureElement}
                  data-index={row.index}
                  aria-posinset={row.index + 1}
                  aria-setsize={items.length}
                  className={mergeClasses(
                    classes.item,
                    row.index > 0 && !grouped && classes.spaced,
                  )}
                  style={{ transform: `translateY(${row.start}px)` }}
                  onContextMenu={(event) => {
                    if (!deletable) return;
                    event.preventDefault();
                    setMenu({ x: event.clientX, y: event.clientY, message });
                  }}
                >
                  {/* The first message of each day carries its day's divider, so the virtualizer measures both. */}
                  {startsDay(row.index) && <DayDivider label={dayLabel(message.at)} />}
                  <div
                    ref={enter(message)}
                    style={{ gridTemplateColumns: `${GUTTER[timeFormat]}px minmax(0, 1fr)` }}
                    className={mergeClasses(
                      classes.row,
                      audienceLabel(message, t) !== null && classes.private,
                      mentioned && classes.mentioned,
                      delivery[message.id]?.state === 'pending' && classes.pending,
                    )}
                  >
                    <Tooltip
                      content={`${formatDate(message.at, dateFormat)} ${formatTime(message.at, timeFormat)}`}
                      relationship="description"
                    >
                      <time
                        className={mergeClasses(
                          classes.gutterTime,
                          grouped && classes.hiddenTime,
                          grouped && 'chat-row-time',
                        )}
                        dateTime={new Date(message.at).toISOString()}
                      >
                        {formatTime(message.at, timeFormat, false)}
                      </time>
                    </Tooltip>
                    <ChatMessageView
                      message={message}
                      newest={newestRolls.has(message.id)}
                      grouped={grouped}
                    />
                    {delivery[message.id]?.state === 'pending' && (
                      <span className={classes.delivery}>{t('chat.sending')}</span>
                    )}
                    {failure?.state === 'failed' && message.kind === 'text' && (
                      <span
                        className={classes.failed}
                        role="alert"
                      >
                        {t('chat.sendFailed', { reason: failure.reason })}
                        <Button
                          appearance="transparent"
                          size="small"
                          onClick={() => void deliver(message)}
                        >
                          {t('common.retry')}
                        </Button>
                      </span>
                    )}
                    {(editable || deletable) && (
                      <div className={mergeClasses(classes.actions, 'chat-row-actions')}>
                        {editable && (
                          <IconAction
                            label={t('chat.edit')}
                            icon={<EditRegular />}
                            onClick={() => startEdit(message)}
                          />
                        )}
                        {deletable && (
                          <IconAction
                            label={t('chat.delete')}
                            icon={<DeleteRegular />}
                            onClick={() => deleteMessage(message)}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
        {awayAt !== null && items.length > 0 && (
          <Button
            className={classes.jump}
            appearance={newCount > 0 ? 'primary' : 'secondary'}
            shape="circular"
            size="small"
            icon={<ArrowDownRegular />}
            onClick={scrollToEnd}
          >
            {newCount > 0 ? (
              <>
                <span className={classes.jumpLabel}>{t('chat.newCount', { count: newCount })}</span>
                {newMentions > 0 && (
                  <span
                    className={classes.mentionChip}
                    aria-label={t('chat.newMentions', { count: newMentions })}
                  >
                    @ {newMentions}
                  </span>
                )}
              </>
            ) : (
              t('chat.toBottom')
            )}
          </Button>
        )}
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
            onClick={() => startEdit(menu.message)}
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
        modalType="alert"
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
