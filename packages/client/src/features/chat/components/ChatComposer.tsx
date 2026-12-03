import type { ChatMessage, TextMessage } from '@fumblevtt/sdk';
import { queryKeys } from '@client/api/queryKeys';
import { queryClient } from '@client/lib/queryClient';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { Sash } from '@client/components/Sash';
import { useDrawerStore } from '@client/stores/drawer';
import {
  Button,
  Caption1,
  Field,
  makeStyles,
  mergeClasses,
  Textarea,
  tokens,
} from '@fluentui/react-components';
import { DismissRegular, SendRegular } from '@fluentui/react-icons';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDeliver, useEditMessage, useLocalChat } from '../api/chat';
import { accept, type Member, suggest, type Suggestion } from '../utils/suggest';

const INPUT_HEIGHT = 112;
const MIN_INPUT_HEIGHT = 40;
const MIN_MESSAGES_HEIGHT = 96;
const LISTBOX_ID = 'chat-suggestions';
export const CHAT_INPUT_ID = 'chat-input';

const localMessage = (playerId: string, playerName: string, text: string): TextMessage => ({
  id: `local:${crypto.randomUUID()}`,
  kind: 'text',
  playerId,
  playerName,
  at: Date.now(),
  text,
  recipients: [],
});

const useStyles = makeStyles({
  // Shrinks with the panel: a field and a textarea are as wide as their content otherwise.
  composer: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    flexShrink: 0,
    minWidth: 0,
    padding: tokens.spacingHorizontalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  field: { minWidth: 0 },
  inputWrap: { position: 'relative', minWidth: 0 },
  input: { width: '100%', minWidth: 0 },
  textarea: { minWidth: 0, maxHeight: 'none', paddingRight: '36px' },
  send: {
    position: 'absolute',
    right: tokens.spacingHorizontalXS,
    bottom: tokens.spacingVerticalXS,
    transitionProperty: 'background-color, color',
    transitionDuration: tokens.durationFaster,
  },
  editing: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  listbox: {
    position: 'absolute',
    bottom: '100%',
    left: tokens.spacingHorizontalM,
    right: tokens.spacingHorizontalM,
    zIndex: 2,
    maxHeight: '240px',
    overflowY: 'auto',
    margin: 0,
    padding: tokens.spacingVerticalXS,
    listStyle: 'none',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow16,
  },
  option: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
  },
  active: { backgroundColor: tokens.colorNeutralBackground1Selected },
  dim: { color: tokens.colorNeutralForeground3 },
});

/** Its own component, so typing does not re-render the messages. */
export function ChatComposer() {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: me } = usePlayerProfile(roomId);
  const { data: users } = useRoomUsers(roomId);
  const deliver = useDeliver();
  const edit = useEditMessage(roomId);
  const [sendError, setSendError] = useState<Error | null>(null);
  const addLocal = useLocalChat((state) => state.add);
  const setEditing = useLocalChat((state) => state.setEditing);
  const editing = useLocalChat((state) => state.editing);
  const prefill = useLocalChat((state) => state.prefill);
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [shownPrefill, setShownPrefill] = useState(prefill?.id ?? 0);
  if (prefill && prefill.id !== shownPrefill) {
    setShownPrefill(prefill.id);
    setText(prefill.text);
    setCaret(prefill.text.length);
  }
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const [active, setActive] = useState({ list: '', index: 0 });
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // The draft comes back once an edit is saved or cancelled.
  const [shownEdit, setShownEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const editId = editing?.id ?? null;
  if (editId !== shownEdit) {
    setShownEdit(editId);
    if (editing) {
      if (shownEdit === null) setDraft(text);
      setText(editing.text);
    } else {
      setText(draft);
    }
  }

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

  const members = useMemo<Member[]>(
    () =>
      (users ?? [])
        .filter((user) => user.id !== me?.id)
        .map((user) => ({
          id: user.id,
          name: user.alias || user.name,
          detail: t(`roles.${user.permission}`),
          online: user.isOnline,
        })),
    [users, me?.id, t],
  );
  const suggestions =
    closedFor === text || editing
      ? []
      : suggest(text.slice(0, caret), members, (name) => t(`chat.commands.${name}`));
  const listKey = suggestions.map((suggestion) => suggestion.key).join();
  const activeIndex = active.list === listKey ? active.index : 0;
  const open = suggestions.length > 0;

  const change = (value: string, at = value.length) => {
    setText(value);
    setCaret(at);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(at, at));
  };
  const pick = (suggestion: Suggestion) => {
    const next = accept(text, caret, suggestion);
    change(next.text, next.caret);
  };

  const submit = () => {
    const value = text.trim();
    if (!value || edit.isPending) return;
    if (editing) {
      edit.mutate({ messageId: editing.id, text: value }, { onSuccess: () => setEditing(null) });
      return;
    }
    if (/^\/help\s*$/i.test(value)) {
      addLocal(localMessage(me?.id ?? '', t('chat.helpName'), t('chat.help')));
      change('');
      return;
    }
    const message: TextMessage = {
      ...localMessage(me?.id ?? '', me ? me.alias || me.name : '', value),
      recipients: undefined,
    };
    setSendError(null);
    change('');
    void deliver(message, (error) => {
      if (inputRef.current?.value) return false;
      setSendError(error);
      change(value);
      return true;
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const index = (activeIndex + step + suggestions.length) % suggestions.length;
        setActive({ list: listKey, index });
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        const suggestion = suggestions[activeIndex];
        if (suggestion) {
          event.preventDefault();
          pick(suggestion);
          return;
        }
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setClosedFor(text);
        return;
      }
    }
    if (event.key === 'Escape' && editing) {
      event.preventDefault();
      setEditing(null);
      return;
    }
    // Only in an empty input, so it never replaces a draft.
    if (event.key === 'ArrowUp' && text === '' && !editing) {
      const messages = queryClient.getQueryData<ChatMessage[]>(queryKeys.room(roomId).chat);
      const last = messages?.findLast((message) => message.playerId === me?.id);
      if (!last) return;
      event.preventDefault();
      // A roll is offered again as a new one, so rolling repeatedly is ↑ and Enter.
      if (last.kind === 'roll') change(`/r ${last.formula}`);
      else setEditing(last);
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    submit();
  };

  const error = editing ? edit.error : sendError;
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
        {open && (
          <ul
            id={LISTBOX_ID}
            role="listbox"
            aria-label={t('chat.suggestions')}
            className={classes.listbox}
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.key}
                id={`${LISTBOX_ID}-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={mergeClasses(classes.option, index === activeIndex && classes.active)}
                // Keeps the focus, and with it the caret, in the input.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(suggestion)}
              >
                <span className={suggestion.dim ? classes.dim : undefined}>{suggestion.label}</span>
                <Caption1 className={classes.dim}>{suggestion.detail}</Caption1>
              </li>
            ))}
          </ul>
        )}
        {editing && (
          <div className={classes.editing}>
            <Caption1>{t('chat.editing')}</Caption1>
            <Button
              appearance="subtle"
              size="small"
              icon={<DismissRegular />}
              aria-label={t('chat.cancelEdit')}
              onClick={() => setEditing(null)}
            />
          </div>
        )}
        <Field
          className={classes.field}
          validationState={error ? 'error' : 'none'}
          validationMessage={error?.message}
        >
          <div className={classes.inputWrap}>
            <Textarea
              className={classes.input}
              resize="none"
              textarea={{
                ref: inputRef,
                id: CHAT_INPUT_ID,
                className: classes.textarea,
                style: { height: inputHeight },
              }}
              role="combobox"
              aria-label={t('chat.message')}
              aria-expanded={open}
              aria-controls={open ? LISTBOX_ID : undefined}
              aria-activedescendant={open ? `${LISTBOX_ID}-${activeIndex}` : undefined}
              aria-autocomplete="list"
              value={text}
              maxLength={2000}
              placeholder={t('chat.placeholder')}
              onChange={(event, data) => {
                setText(data.value);
                setSendError(null);
                setCaret(event.target.selectionStart);
              }}
              onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
              onKeyDown={onKeyDown}
            />
            <Button
              className={classes.send}
              appearance={text.trim() ? 'primary' : 'transparent'}
              size="small"
              icon={<SendRegular />}
              aria-label={editing ? t('chat.saveEdit') : t('chat.send')}
              disabled={!text.trim() || edit.isPending}
              onClick={submit}
            />
          </div>
        </Field>
      </div>
    </>
  );
}
