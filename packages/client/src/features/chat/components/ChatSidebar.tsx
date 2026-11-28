import type { ChatMessage } from '@fumblevtt/sdk';
import { isRoomAdmin, RolePermission, WebsocketEvents } from '@fumblevtt/shared';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { Panel, PanelHeader } from '@client/components/Explorer/Explorer';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { Sash } from '@client/components/Sash';
import { showToast } from '@client/components/Toast/toast.service';
import { formatDate, useDateTimeFormatStore } from '@client/stores/dateTimeFormat';
import { isPanelShown, useDrawerStore } from '@client/stores/drawer';
import { useRollModeStore } from '@client/stores/rollMode';
import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Divider,
  Field,
  makeStyles,
  MenuItem,
  Spinner,
  Switch,
  Textarea,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ArrowDownRegular,
  ArrowUploadRegular,
  ArrowUpRegular,
  BroomRegular,
  DeleteRegular,
} from '@fluentui/react-icons';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChat, useChatDeletion, useSendMessage } from '../api/chat';
import { ChatMessageView } from './ChatMessageView';

const STICK_DISTANCE = 32;
const DIVIDER_MARGIN = 12;
const NO_MESSAGES: ChatMessage[] = [];
const INPUT_HEIGHT = 112;
const MIN_INPUT_HEIGHT = 40;
const MIN_MESSAGES_HEIGHT = 96;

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
  // Shrinks with the panel: a field and a textarea are as wide as their content otherwise.
  composer: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    minWidth: 0,
    padding: tokens.spacingHorizontalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  field: { minWidth: 0 },
  input: { width: '100%', minWidth: 0 },
  textarea: { minWidth: 0, maxHeight: 'none' },
  srOnly: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});

const isSameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();

const rollSummary = (message: ChatMessage) =>
  message.kind === 'roll'
    ? {
        title: `${message.characterName ?? message.playerName}: ${message.label}`,
        text: `${message.formula} = ${message.total}`,
      }
    : null;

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
  const [menu, setMenu] = useState<(ContextMenuPosition & { messageId: string }) | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToEnd = useRef(true);
  const items = messages.data ?? NO_MESSAGES;
  const dateFormat = useDateTimeFormatStore((state) => state.dateFormat);

  // Only the visible messages render; long roll histories made every keystroke slow.
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    getItemKey: (index) => items[index]?.id ?? index,
    overscan: 6,
    gap: 12,
    paddingEnd: 12,
    scrollPaddingEnd: 12,
  });
  const last = items.at(-1);
  const startsDay = (index: number) => {
    const previous = items[index - 1];
    const message = items[index];
    return !!message && (!previous || !isSameDay(previous.at, message.at));
  };
  const dayLabel = (at: number) =>
    isSameDay(at, Date.now()) ? t('chat.today') : formatDate(at, dateFormat);
  const scrollOffset = virtualizer.scrollOffset ?? 0;
  const rows = virtualizer.getVirtualItems();
  // Laid out like a row's divider, so it takes over exactly as the row reaches the top.
  const topRow = rows.findLast((row) => row.start < scrollOffset);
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

  const shown = useDrawerStore((state) => isPanelShown(state, 'chat'));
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

  // The chat stays mounted while hidden; rolls then show as toasts instead.
  useEffect(() => {
    const onMessage = (message: ChatMessage) => {
      const summary = rollSummary(message);
      if (!summary || isPanelShown(useDrawerStore.getState(), 'chat')) return;
      showToast({ intent: 'info', toaster: 'board', ...summary });
    };
    socket.on(WebsocketEvents.CHAT_MESSAGE, onMessage);
    return () => {
      socket.off(WebsocketEvents.CHAT_MESSAGE, onMessage);
    };
  }, [socket]);

  const deleteMessage = (messageId: string) =>
    remove.mutate(messageId, {
      onError: (error) =>
        showToast({ intent: 'error', title: t('chat.deleteFailed'), text: error.message }),
    });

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
            return (
              <li
                key={row.key}
                ref={virtualizer.measureElement}
                data-index={row.index}
                aria-posinset={row.index + 1}
                aria-setsize={items.length}
                className={classes.item}
                style={{ transform: `translateY(${row.start}px)` }}
                onContextMenu={(event) => {
                  if (!isAdmin) return;
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, messageId: message.id });
                }}
              >
                {/* The first message of each day carries its day's divider, so the virtualizer measures both. */}
                {startsDay(row.index) && (
                  <Divider className={classes.divider}>{dayLabel(message.at)}</Divider>
                )}
                {message.whisper && <Caption1 italic>{t('chat.whispered')}</Caption1>}
                <ChatMessageView
                  message={message}
                  newest={newestRolls.has(message.id)}
                />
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
        <MenuItem
          icon={<DeleteRegular />}
          onClick={() => {
            if (menu) deleteMessage(menu.messageId);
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

/** Its own component, so typing does not re-render the messages. */
function ChatComposer() {
  const { t } = useTranslation();
  const classes = useStyles();
  const send = useSendMessage();
  const [text, setText] = useState('');
  const whisper = useRollModeStore((state) => state.whisper);
  const setWhisper = useRollModeStore((state) => state.setWhisper);
  // Remembered in every room; while dragging, only the composer updates, saved on release.
  const savedHeight = useDrawerStore((state) => state.chatInputHeight) ?? INPUT_HEIGHT;
  const setSavedHeight = useDrawerStore((state) => state.setChatInputHeight);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const inputHeight = dragHeight ?? savedHeight;
  const composerRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef({ height: inputHeight, max: inputHeight });

  const maxHeight = () => {
    const composer = composerRef.current;
    const panel = composer?.parentElement;
    if (!composer || !panel) return inputHeight;
    const spare = panel.clientHeight - composer.offsetHeight - MIN_MESSAGES_HEIGHT;
    return Math.max(MIN_INPUT_HEIGHT, inputHeight + spare);
  };
  const clamp = (height: number, max: number) =>
    Math.round(Math.min(Math.max(height, MIN_INPUT_HEIGHT), max));

  const submit = () => {
    const value = text.trim();
    if (!value || send.isPending) return;
    send.mutate(value, { onSuccess: () => setText('') });
  };

  return (
    <>
      <Sash
        label={t('chat.resizeInput')}
        onDragStart={() => {
          dragStart.current = { height: inputHeight, max: maxHeight() };
        }}
        onDrag={(delta) =>
          setDragHeight(clamp(dragStart.current.height - delta, dragStart.current.max))
        }
        onDragEnd={() => {
          if (dragHeight !== null) setSavedHeight(dragHeight);
          // Dragged up, the input grows.
          setDragHeight(null);
        }}
        onStep={(step) => setSavedHeight(clamp(inputHeight - step, maxHeight()))}
      />
      <div
        ref={composerRef}
        className={classes.composer}
      >
        <Field
          className={classes.field}
          label={t('chat.message')}
          validationState={send.isError ? 'error' : 'none'}
          validationMessage={send.isError ? send.error.message : undefined}
        >
          <Textarea
            className={classes.input}
            resize="none"
            textarea={{ className: classes.textarea, style: { height: inputHeight } }}
            value={text}
            maxLength={2000}
            placeholder={t('chat.placeholder')}
            onChange={(_, data) => setText(data.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey) return;
              event.preventDefault();
              submit();
            }}
          />
        </Field>
        <Switch
          label={t('chat.whisperRolls')}
          checked={whisper}
          onChange={(_, data) => setWhisper(data.checked)}
        />
      </div>
    </>
  );
}
