import { isSaveShortcut } from '@client/utils/keyboard';
import { cachedNotes, type Note, noteFileUrl, useNoteMutations, useNotes } from '@client/api/notes';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useNoteViewStore } from '@client/stores/drawer';
import { useNotesStore } from '@client/features/notes/stores/notes';
import { tabKey, useTabs, useTabsStore } from '@client/stores/tabs';
import { IconAction } from '@client/components/IconAction';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import {
  formatNoteLink,
  isNoteAttachment,
  type NoteSession,
  resolveNoteLink,
  WebsocketEvents,
} from '@fumblevtt/shared';
import {
  BookOpenRegular,
  EditRegular,
  TextColumnOneNarrowRegular,
  TextColumnOneWideRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownPreview } from './MarkdownPreview';
import { READABLE_LINE_WIDTH } from '../utils/layout';
import { folderNames } from '../utils/notesTree';
import { noteSync } from '../utils/noteSync';
import { type EmbedSyntax, embedText, noteAttachments } from '../utils/noteAttachments';

const STATUS_TEXT = {
  saved: 'notes.document.status.saved',
  saving: 'notes.document.status.saving',
  error: 'notes.document.status.error',
} as const;

const NO_NOTES: Note[] = [];

function embedSource(
  roomId: string,
  notes: readonly Note[],
  sourcePath: string,
  syntax: EmbedSyntax,
  target: string,
): string | null {
  const found = resolveNoteLink(notes, { syntax, target }, sourcePath);
  return found?.id && isNoteAttachment(found.path) ? noteFileUrl(roomId, found.id) : null;
}

const useStyles = makeStyles({
  hidden: {
    display: 'none',
  },
  root: {
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    minWidth: 0,
  },
  header: {
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    height: '32px',
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalXS,
  },
  breadcrumb: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '12px',
    color: tokens.colorNeutralForeground3,
  },
  title: {
    color: tokens.colorNeutralForeground2,
  },
  status: {
    flexShrink: 0,
    fontSize: '12px',
    color: tokens.colorNeutralForeground4,
  },
  statusError: {
    color: tokens.colorPaletteRedForeground1,
  },
  body: {
    position: 'relative',
    flex: 1,
    minHeight: 0,
  },
  view: {
    position: 'absolute',
    inset: 0,
    overflowY: 'auto',
  },
  readable: {
    '& .cm-editor .cm-content': {
      maxWidth: READABLE_LINE_WIDTH,
      marginLeft: 'auto',
      marginRight: 'auto',
    },
  },
  readablePreview: {
    maxWidth: READABLE_LINE_WIDTH,
    marginLeft: 'auto',
    marginRight: 'auto',
  },
});

interface NoteDocumentProps {
  note: Note & { id: string };
  session: NoteSession;
  active: boolean;
  onResync: (session: NoteSession, lostChanges: boolean) => void;
}

export function NoteDocument({ note, session, active, onResync }: NoteDocumentProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const notesStore = useNotesStore();
  const tabs = useTabsStore();
  const { data: allNotes = NO_NOTES } = useNotes(roomId);
  const notes = useMemo(
    () => allNotes.filter((other) => other.playerId === note.playerId),
    [allNotes, note.playerId],
  );
  const { create, upload } = useNoteMutations(roomId);
  const embedSyntax = useNoteViewStore((state) => state.embedSyntax);
  const { socket, status } = useRoomSocket();
  const defaultMode = useNoteViewStore((state) => state.mode);
  const setDefaultMode = useNoteViewStore((state) => state.setMode);
  const readable = useNoteViewStore((state) => state.readableLineLength);
  const setReadable = useNoteViewStore((state) => state.setReadableLineLength);
  const [mode, setMode] = useState(defaultMode);
  const key = tabKey({ kind: 'note', id: note.id });
  const folders = folderNames(note.path);

  const [content, setContent] = useState(session.doc);
  const [pending, setPending] = useState(false);
  const [sync] = useState(() =>
    noteSync({ socket, noteId: note.id, session, onPendingChange: setPending, onResync }),
  );
  const ownedNotes = useEffectEvent(() =>
    cachedNotes(roomId).filter((other) => other.playerId === note.playerId),
  );
  const resolveEmbed = useEffectEvent((syntax: EmbedSyntax, target: string) =>
    embedSource(roomId, ownedNotes(), note.path, syntax, target),
  );
  const uploadImage = useEffectEvent(async (file: File, name: string) => {
    try {
      const entry = await upload.mutateAsync({
        playerId: note.playerId,
        name,
        file,
      });
      const entries = [...ownedNotes().filter((other) => other.id !== entry.id), entry];
      return embedText(embedSyntax, formatNoteLink(entries, embedSyntax, entry, note.path));
    } catch (error) {
      showToast({
        intent: 'error',
        title: t('notes.attachments.errors.upload', { name }),
        text: error instanceof Error ? error.message : undefined,
      });
      return null;
    }
  });
  const [attachments] = useState(() =>
    noteAttachments({
      upload: (file, name) => uploadImage(file, name),
      resolveEmbed: (syntax, target) => resolveEmbed(syntax, target),
    }),
  );
  const previewEmbed = useCallback(
    (syntax: EmbedSyntax, target: string) => embedSource(roomId, notes, note.path, syntax, target),
    [roomId, notes, note.path],
  );
  const saveStatus = !pending ? 'saved' : status === 'connected' ? 'saving' : 'error';

  const saveNow = useEffectEvent(() =>
    socket.emit(WebsocketEvents.NOTE_SAVE, note.id, (saved) => {
      if (!saved)
        showToast({ intent: 'error', title: t('notes.document.errors.save', { name: note.name }) });
    }),
  );
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSaveShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      saveNow();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [active]);

  const noteNames = useMemo(
    () => [
      ...new Set(
        notes
          .filter((note) => !note.isFolder)
          .map((note) =>
            isNoteAttachment(note.path) ? (note.path.split('/').pop() ?? note.name) : note.name,
          ),
      ),
    ],
    [notes],
  );
  const linkExists = useCallback(
    (target: string) => resolveNoteLink(notes, { syntax: 'wiki', target }, note.path) !== undefined,
    [notes, note.path],
  );

  const openNote = (target: Note) => {
    if (!target.id) return;
    const state = notesStore.getState();
    if (target.parentPath) state.openFolder(target.playerId, target.parentPath);
    state.select({ playerId: target.playerId, path: target.path });
    tabs.getState().open('note', target.id, { focus: true });
  };

  const openLink = (target: string) => {
    // A link to a missing note creates it, as in Obsidian.
    const existing = resolveNoteLink(notes, { syntax: 'wiki', target }, note.path);
    if (existing) return openNote(existing);
    const name = target.split('/').pop()?.trim();
    if (!name) return;
    create.mutate(
      { name, parentPath: note.parentPath, isFolder: false, playerId: note.playerId },
      {
        onSuccess: openNote,
        onError: (error) =>
          showToast({
            intent: 'error',
            title: t('notes.document.errors.createLink', { name }),
            text: error.message,
          }),
      },
    );
  };

  const editorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const focusContent = useCallback((view: 'source' | 'preview') => {
    if (view === 'source') editorRef.current?.querySelector<HTMLElement>('.cm-content')?.focus();
    else previewRef.current?.focus({ preventScroll: true });
  }, []);
  // An effect, as the focus request comes from elsewhere and this tab may only be shown after it.
  const wantsFocus = useTabs((state) => state.focusKey === key);
  useEffect(() => {
    if (active && wantsFocus && tabs.getState().takeFocus(key)) focusContent(mode);
  }, [active, wantsFocus, tabs, key, focusContent, mode]);

  const toggleMode = () => {
    const next = mode === 'source' ? 'preview' : 'source';
    // Render the target view synchronously, so it can take the focus.
    flushSync(() => setMode(next));
    setDefaultMode(next);
    focusContent(next);
  };

  return (
    <div
      className={classes.root}
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'e') {
          event.preventDefault();
          toggleMode();
        }
      }}
    >
      <div className={classes.header}>
        <span
          className={classes.breadcrumb}
          title={[...folders, note.name].join(' / ')}
        >
          {folders.map((folder) => `${folder} › `).join('')}
          <span className={classes.title}>{note.name}</span>
        </span>
        <span
          className={mergeClasses(classes.status, saveStatus === 'error' && classes.statusError)}
          aria-live="polite"
        >
          {t(STATUS_TEXT[saveStatus])}
        </span>
        <IconAction
          label={readable ? t('notes.document.fullWidth') : t('notes.document.readableLineLength')}
          icon={readable ? <TextColumnOneWideRegular /> : <TextColumnOneNarrowRegular />}
          onClick={() => setReadable(!readable)}
        />
        <IconAction
          label={mode === 'source' ? t('notes.document.readingView') : t('notes.document.edit')}
          icon={mode === 'source' ? <BookOpenRegular /> : <EditRegular />}
          onClick={toggleMode}
        />
      </div>

      <div className={classes.body}>
        {/* Kept mounted while reading, so its undo history and cursor stay. */}
        <div
          ref={editorRef}
          className={mergeClasses(
            classes.view,
            readable && classes.readable,
            mode !== 'source' && classes.hidden,
          )}
        >
          <MarkdownEditor
            initialValue={session.doc}
            extensions={[sync, attachments]}
            onChange={(value, remote) => {
              setContent(value);
              if (!remote) tabs.getState().keep(key);
            }}
            getNoteNames={() => noteNames}
            onOpenLink={openLink}
          />
        </div>
        {mode === 'preview' ? (
          <div
            ref={previewRef}
            className={classes.view}
            tabIndex={-1}
          >
            <MarkdownPreview
              markdown={content}
              className={readable ? classes.readablePreview : undefined}
              linkExists={linkExists}
              resolveEmbed={previewEmbed}
              onOpenLink={openLink}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
