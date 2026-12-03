import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import {
  ExplorerSection,
  ExplorerSections,
  Panel,
  PanelHeader,
} from '@client/components/Explorer/Explorer';
import i18n from '@client/lib/i18n';
import { useRollModeStore } from '@client/stores/rollMode';
import type { Roll } from '@fumblevtt/sdk';
import { WebsocketEvents } from '@fumblevtt/shared';
import { makeStyles, MenuItem, tokens } from '@fluentui/react-components';
import {
  ArrowSyncRegular,
  DeleteRegular,
  EditRegular,
  StarOffRegular,
  StarRegular,
} from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isSaved, type RecentRoll, type SavedRoll, useRecentRolls } from '../stores/recentRolls';
import { RollForm } from './RollForm';
import { RollDetails, RollRow } from './RollRow';

const useStyles = makeStyles({
  header: { paddingLeft: '12px' },
  body: {
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
    scrollbarWidth: 'thin',
  },
  error: {
    margin: 0,
    padding: `0 ${tokens.spacingHorizontalS} 10px 12px`,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorStatusDangerForeground1,
    overflowWrap: 'anywhere',
  },
  lists: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 0 220px',
    minHeight: 0,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  list: {
    containerType: 'inline-size',
    margin: 0,
    padding: 0,
    paddingBottom: tokens.spacingVerticalXS,
    listStyle: 'none',
  },
  hint: {
    margin: 0,
    padding: '2px 10px 10px 18px',
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },
});

function useRoll() {
  const { socket } = useRoomSocket();
  return useMutation({
    mutationFn: ({ formula, label }: SavedRoll) =>
      new Promise<Roll>((resolve, reject) => {
        const { whisper } = useRollModeStore.getState();
        socket
          .timeout(10_000)
          .emit(WebsocketEvents.ROLL, { formula, label, whisper }, (timeout, result) => {
            if (timeout) reject(new Error(i18n.t('dice.timeout')));
            else if ('error' in result) reject(new Error(result.error));
            else resolve(result);
          });
      }),
  });
}

const EMPTY: SavedRoll = { formula: '', label: '' };

type RollMenu = { position: ContextMenuPosition; roll: SavedRoll; recent?: RecentRoll };

export function DicePanel() {
  const { t } = useTranslation();
  const classes = useStyles();
  const body = useRef<HTMLDivElement>(null);
  const recent = useRecentRolls((state) => state.rolls);
  const saved = useRecentRolls((state) => state.saved);
  const remember = useRecentRolls((state) => state.remember);
  const forget = useRecentRolls((state) => state.forget);
  const pin = useRecentRolls((state) => state.pin);
  const unpin = useRecentRolls((state) => state.unpin);
  const replaceSaved = useRecentRolls((state) => state.replaceSaved);
  const roll = useRoll();
  const [savedOpen, setSavedOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [picked, setPicked] = useState<RecentRoll | null>();
  const [menu, setMenu] = useState<RollMenu | null>(null);
  const [draft, setDraft] = useState<{ key: number; roll: SavedRoll; source: SavedRoll | null }>({
    key: 0,
    roll: EMPTY,
    source: null,
  });
  const editing = draft.source && isSaved(saved, draft.source) ? draft.source : null;
  const opened = picked === undefined ? recent[0] : picked;

  const openDraft = (entry: SavedRoll, source: SavedRoll | null) => {
    body.current?.scrollTo({ top: 0 });
    setDraft({ key: draft.key + 1, roll: entry, source });
  };
  const rollFormula = ({ formula, label }: SavedRoll) => {
    if (roll.isPending) return;
    roll.mutate(
      { formula, label: label || formula },
      {
        onSuccess: ({ id, total, dice, dropped, exploded, whisper }) => {
          setPicked(undefined);
          remember({ id, formula, label, total, dice, dropped, exploded, whisper });
        },
      },
    );
  };
  const toggleSaved = ({ formula, label }: SavedRoll) => {
    const entry = { formula, label };
    if (isSaved(saved, entry)) unpin(entry);
    else pin(entry);
  };
  const edit = (entry: SavedRoll, isRecent: boolean) => openDraft(entry, isRecent ? null : entry);
  const nameOf = (entry: SavedRoll) => entry.label || entry.formula;

  const savedSection = (
    <ExplorerSection
      title={t('dice.saved')}
      count={saved.length || undefined}
      open={savedOpen}
      onOpenChange={setSavedOpen}
      first
    >
      {saved.length ? (
        <ul className={classes.list}>
          {saved.map((entry) => (
            <RollRow
              key={`${entry.label}\u0000${entry.formula}`}
              roll={entry}
              selected={entry === editing}
              menuOpen={menu?.roll === entry}
              label={t('dice.rollAgain', { formula: nameOf(entry) })}
              quickAction={{
                label: t('dice.edit', { formula: nameOf(entry) }),
                icon: <EditRegular />,
                onClick: () => edit(entry, false),
              }}
              onClick={() => rollFormula(entry)}
              onMenu={(position) => setMenu({ position, roll: entry })}
            />
          ))}
        </ul>
      ) : (
        <p
          data-explorer-message=""
          className={classes.hint}
        >
          {t('dice.savedEmpty')}
        </p>
      )}
    </ExplorerSection>
  );

  const historySection = (
    <ExplorerSection
      title={t('dice.recent')}
      count={recent.length || undefined}
      open={historyOpen}
      onOpenChange={setHistoryOpen}
    >
      {recent.length ? (
        <ul className={classes.list}>
          {recent.map((entry, index) => {
            const expanded = entry === opened;
            return (
              <RollRow
                key={entry.id ?? entry.formula}
                roll={entry}
                total={entry.total}
                expanded={expanded}
                menuOpen={menu?.roll === entry}
                label={t('dice.showRoll', { name: nameOf(entry), total: entry.total ?? '–' })}
                quickAction={{
                  label: t('dice.rollAgain', { formula: nameOf(entry) }),
                  icon: <ArrowSyncRegular />,
                  onClick: () => rollFormula(entry),
                }}
                onClick={() => setPicked(expanded ? null : entry)}
                onMenu={(position) => setMenu({ position, roll: entry, recent: entry })}
              >
                {expanded && (
                  <RollDetails
                    roll={entry}
                    newest={index === 0}
                  />
                )}
              </RollRow>
            );
          })}
        </ul>
      ) : (
        <p
          data-explorer-message=""
          className={classes.hint}
        >
          {t('dice.recentEmpty')}
        </p>
      )}
    </ExplorerSection>
  );

  return (
    <Panel
      role="group"
      aria-label={t('dice.panelLabel')}
    >
      <PanelHeader
        className={classes.header}
        title={t('dice.title')}
      />
      <div
        ref={body}
        className={classes.body}
      >
        <RollForm
          key={draft.key}
          initial={draft.roll}
          editing={editing}
          onRoll={rollFormula}
          onSave={(next) => {
            if (editing) replaceSaved(editing, next);
            openDraft(EMPTY, null);
          }}
          onCancel={() => openDraft(EMPTY, null)}
        />
        {roll.isError && (
          <p
            className={classes.error}
            role="alert"
          >
            {roll.error.message}
          </p>
        )}
        <div className={classes.lists}>
          <ExplorerSections
            id="dice"
            fill={1}
            fillOpen={historyOpen}
            sections={[
              { key: 'saved', node: savedSection },
              { key: 'history', node: historySection },
            ]}
          />
        </div>
      </div>
      <ContextMenu
        position={menu?.position ?? null}
        onClose={() => setMenu(null)}
      >
        {menu && (
          <>
            <MenuItem
              icon={<ArrowSyncRegular />}
              onClick={() => rollFormula(menu.roll)}
            >
              {t(menu.recent ? 'dice.menu.again' : 'dice.roll')}
            </MenuItem>
            <MenuItem
              icon={<EditRegular />}
              onClick={() => edit(menu.roll, menu.recent !== undefined)}
            >
              {t(menu.recent ? 'dice.menu.change' : 'dice.menu.edit')}
            </MenuItem>
            {menu.recent && (
              <MenuItem
                icon={isSaved(saved, menu.roll) ? <StarOffRegular /> : <StarRegular />}
                onClick={() => toggleSaved(menu.roll)}
              >
                {t(isSaved(saved, menu.roll) ? 'dice.menu.unsave' : 'dice.menu.save')}
              </MenuItem>
            )}
            <MenuItem
              icon={<DeleteRegular />}
              onClick={() => (menu.recent ? forget(menu.recent) : unpin(menu.roll))}
            >
              {t('dice.menu.remove')}
            </MenuItem>
          </>
        )}
      </ContextMenu>
    </Panel>
  );
}
