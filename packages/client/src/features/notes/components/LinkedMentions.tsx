import { useNoteBacklinks } from '@client/api/notes';
import { ExplorerMessage, ExplorerSection } from '@client/components/Explorer/Explorer';
import { useRoomId } from '@client/components/Room/RoomContext';
import { getActiveTab, useTabs, useTabsStore } from '@client/stores/tabs';
import { makeStyles, tokens } from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../stores/notes';

const useStyles = makeStyles({
  list: { listStyle: 'none', margin: 0, padding: 0 },
  item: {
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: '20px',
    paddingRight: tokens.spacingHorizontalS,
  },
  source: {
    border: 'none',
    background: 'none',
    padding: 0,
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorBrandForegroundLink,
    ':hover': { textDecoration: 'underline' },
  },
  snippet: {
    margin: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
});

export function LinkedMentions() {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const notesStore = useNotesStore();
  const [open, setOpen] = useState(true);
  const active = useTabs(getActiveTab);
  const noteId = active?.kind === 'note' ? active.id : null;
  const { data: backlinks = [] } = useNoteBacklinks(roomId, noteId ?? '', {
    enabled: noteId !== null,
  });

  return (
    <ExplorerSection
      title={t('notes.linkedMentions.title', { count: noteId ? backlinks.length : 0 })}
      open={open}
      onOpenChange={setOpen}
    >
      {!noteId ? (
        <ExplorerMessage>{t('notes.linkedMentions.noNote')}</ExplorerMessage>
      ) : backlinks.length === 0 ? (
        <ExplorerMessage>{t('notes.linkedMentions.none')}</ExplorerMessage>
      ) : (
        <ul className={classes.list}>
          {backlinks.map((link) => (
            <li
              key={link.id}
              className={classes.item}
            >
              <button
                type="button"
                className={classes.source}
                onClick={() => {
                  const state = notesStore.getState();
                  const parentPath = link.path.slice(0, link.path.lastIndexOf('/'));
                  if (parentPath) state.openFolder(link.playerId, parentPath);
                  state.select({ playerId: link.playerId, path: link.path });
                  tabs.getState().open('note', link.id, { focus: true });
                }}
              >
                {link.name}
              </button>
              {link.snippets.map((snippet) => (
                <p
                  key={snippet}
                  className={classes.snippet}
                  title={snippet}
                >
                  {snippet}
                </p>
              ))}
            </li>
          ))}
        </ul>
      )}
    </ExplorerSection>
  );
}
