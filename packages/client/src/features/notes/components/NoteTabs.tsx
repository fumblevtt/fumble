import { type Note, noteFileUrl, useNotes } from '@client/api/notes';
import { showToast } from '@client/components/Toast/toast.service';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { isNoteAttachment, type NoteSession, WebsocketEvents } from '@fumblevtt/shared';
import { useRoomId } from '@client/components/Room/RoomContext';
import { getActiveTab, useTabs, useTabsStore } from '@client/stores/tabs';
import { Button, makeStyles, mergeClasses, Spinner, tokens } from '@fluentui/react-components';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/shallow';
import { NoteDocument } from './NoteDocument';

const useStyles = makeStyles({
  area: { backgroundColor: tokens.colorNeutralBackground1 },
  hidden: { display: 'none' },
  tab: { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minWidth: 0 },
  message: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalM,
    height: '100%',
    padding: tokens.spacingHorizontalXXL,
    boxSizing: 'border-box',
    color: tokens.colorNeutralForeground3,
    textAlign: 'center',
  },
  attachment: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalS,
    height: '100%',
    padding: tokens.spacingHorizontalL,
    boxSizing: 'border-box',
    color: tokens.colorNeutralForeground3,
  },
  image: { maxWidth: '100%', maxHeight: '100%', minHeight: 0, objectFit: 'contain' },
});

function AttachmentView({ note }: { note: Note & { id: string } }) {
  const classes = useStyles();
  const roomId = useRoomId();
  const name = note.path.slice(note.path.lastIndexOf('/') + 1);
  return (
    <figure className={classes.attachment}>
      <img
        className={classes.image}
        src={noteFileUrl(roomId, note.id)}
        alt={name}
      />
      <figcaption>{name}</figcaption>
    </figure>
  );
}

export function NoteTabs({ className }: { className?: string }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const noteIds = useTabs(
    useShallow((state) => state.tabs.filter((tab) => tab.kind === 'note').map((tab) => tab.id)),
  );
  const active = useTabs(getActiveTab);
  return (
    <div
      className={mergeClasses(
        className,
        classes.area,
        !!active && active.kind !== 'note' && classes.hidden,
      )}
    >
      {noteIds.map((noteId) => {
        const isActive = active?.kind === 'note' && active.id === noteId;
        return (
          <div
            key={noteId}
            className={mergeClasses(classes.tab, !isActive && classes.hidden)}
          >
            <NoteView
              noteId={noteId}
              active={isActive}
            />
          </div>
        );
      })}
      {!active && <div className={classes.message}>{t('notes.tabs.empty')}</div>}
    </div>
  );
}

export function NoteView({ noteId, active }: { noteId: string; active: boolean }) {
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: notes } = useNotes(roomId);
  const note = notes?.find((entry) => entry.id === noteId);
  if (!note) {
    return (
      <div className={classes.message}>
        <Spinner size="small" />
      </div>
    );
  }
  if (isNoteAttachment(note.path)) return <AttachmentView note={{ ...note, id: noteId }} />;
  return (
    <NoteEditorView
      noteId={noteId}
      active={active}
    />
  );
}

function NoteEditorView({ noteId, active }: { noteId: string; active: boolean }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { socket } = useRoomSocket();
  const { data: notes } = useNotes(roomId);
  const note = notes?.find((entry) => entry.id === noteId);
  const [session, setSession] = useState<NoteSession | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let open = true;
    socket.emit(WebsocketEvents.NOTE_OPEN, noteId, (opened) => {
      if (!open) return;
      if (opened) setSession(opened);
      else setError(true);
    });
    return () => {
      open = false;
      socket.emit(WebsocketEvents.NOTE_CLOSE, noteId);
    };
  }, [socket, noteId]);

  if (session && note)
    return (
      <NoteDocument
        // A new session starts a new editor.
        key={session.epoch}
        note={{ ...note, id: noteId }}
        session={session}
        active={active}
        onResync={(next, lostChanges) => {
          if (lostChanges)
            showToast({ intent: 'warning', title: t('notes.document.errors.resync') });
          setSession(next);
        }}
      />
    );
  if (error) {
    return (
      <div className={classes.message}>
        <span>{t('notes.tabs.openFailed')}</span>
        <Button
          onClick={() => tabs.getState().close((tab) => tab.kind === 'note' && tab.id === noteId)}
        >
          {t('common.close')}
        </Button>
      </div>
    );
  }
  return (
    <div className={classes.message}>
      <Spinner size="small" />
    </div>
  );
}
