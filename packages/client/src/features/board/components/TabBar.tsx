import { useNotes } from '@client/api/notes';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useCharacterTrees, useExportCharacter } from '@client/features/characters/api/characters';
import { useRoom } from '@client/api/room/useRoom';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { OpenInNewWindowMenuItem } from '@client/components/Explorer/OpenInNewWindowMenuItem';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import {
  SceneActionMenuItems,
  useSummonDialog,
} from '@client/features/scenes/components/SceneActionMenuItems';
import { useAudioEngineState } from '@client/features/audio/hooks/useRoomAudio';
import { isPlaying } from '@client/features/audio/utils/playback';
import { useRoomId } from '@client/components/Room/RoomContext';
import { isStandaloneWindow, type Tab, tabKey, useTabs, useTabsStore } from '@client/stores/tabs';
import {
  Button,
  makeStyles,
  MenuDivider,
  MenuItem,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ContactCardRegular,
  DismissRegular,
  DocumentTextRegular,
  ImageRegular,
  PinRegular,
  Speaker2Regular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { isNoteImage, isNoteMarkdown, isRoomAdmin, RolePermission } from '@fumblevtt/shared';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useRevealTab } from '../hooks/useRevealTab';

const DRAG_DATA_TYPE = 'application/x-fumblevtt-tab';

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    flexShrink: 0,
    height: '35px',
    overflowX: 'auto',
    overflowY: 'hidden',
    scrollbarWidth: 'none',
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  tab: {
    position: 'relative',
    display: 'flex',
    flexShrink: 0,
    alignItems: 'center',
    gap: '6px',
    maxWidth: '220px',
    height: '100%',
    boxSizing: 'border-box',
    paddingLeft: '12px',
    paddingRight: '4px',
    fontSize: '13px',
    color: tokens.colorNeutralForeground3,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    cursor: 'pointer',
    userSelect: 'none',
    ':hover': { backgroundColor: tokens.colorNeutralBackground3Hover },
    ':hover > button': { opacity: 1 },
    ':focus-visible': {
      outlineWidth: '1px',
      outlineStyle: 'solid',
      outlineColor: tokens.colorBrandStroke1,
      outlineOffset: '-1px',
    },
  },
  active: {
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1 },
    '::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      borderTop: `1px solid ${tokens.colorBrandStroke1}`,
    },
    '::after': {
      content: '""',
      position: 'absolute',
      bottom: '-1px',
      left: 0,
      right: 0,
      borderBottom: `1px solid ${tokens.colorNeutralBackground1}`,
    },
  },
  dropBefore: {
    boxShadow: `inset 2px 0 0 ${tokens.colorBrandStroke1}`,
  },
  icon: {
    display: 'flex',
    flexShrink: 0,
    fontSize: '16px',
  },
  label: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  preview: {
    fontStyle: 'italic',
  },
  playersScene: {
    fontWeight: tokens.fontWeightSemibold,
  },
  close: {
    minWidth: '20px',
    width: '20px',
    height: '20px',
    opacity: 0,
  },
  closeVisible: {
    opacity: 1,
  },
  buttonIcon: {
    width: '16px',
    height: '16px',
    fontSize: '16px',
  },
  pin: {
    display: 'flex',
    justifyContent: 'center',
    width: '20px',
    fontSize: '16px',
  },
  rest: {
    flex: 1,
  },
});

function cycleStep(event: KeyboardEvent): 1 | -1 | 0 {
  if (event.ctrlKey && !event.altKey && event.key === 'Tab') return event.shiftKey ? -1 : 1;
  if (!event.altKey || event.ctrlKey) return 0;
  if (event.key === 'PageDown') return 1;
  if (event.key === 'PageUp') return -1;
  return 0;
}

function SceneAudioIndicator({ sceneId }: { sceneId: string }) {
  const classes = useStyles();
  const { t } = useTranslation();
  const { tracks } = useAudioEngineState();
  const playing = Object.values(tracks).some(
    (status) => isPlaying(status) && status.sceneIds.includes(sceneId),
  );
  if (!playing) return null;
  return (
    <span
      className={classes.icon}
      role="img"
      aria-label={t('tabs.playingAudio')}
      title={t('tabs.playingAudio')}
    >
      <Speaker2Regular />
    </span>
  );
}

export function TabBar() {
  const classes = useStyles();
  const { t } = useTranslation();
  const roomId = useRoomId();
  const summon = useSummonDialog();
  const tabsStore = useTabsStore();
  const tabs = useTabs((state) => state.tabs);
  const activeKey = useTabs((state) => state.activeKey);
  const { showScene } = useSceneTabs();
  const revealTab = useRevealTab();

  const { data: me } = usePlayerProfile(roomId);
  const isAdmin = isRoomAdmin(me?.permission);
  const canNavigate = useCan(roomId)(RolePermission.NavigateScenes);
  const scenes = useSceneItems(roomId, { enabled: canNavigate });
  const playersSceneId = useRoom(roomId).data?.activeSceneId;
  const { data: notes, isSuccess: notesLoaded } = useNotes(roomId);
  const { data: characterTrees, isSuccess: charactersLoaded } = useCharacterTrees(roomId);
  const exportCharacter = useExportCharacter(roomId);
  const characters = new Map(
    (characterTrees ?? []).flatMap((tree) =>
      tree.entries.flatMap((entry) => (entry.id ? [[entry.id, entry.name] as const] : [])),
    ),
  );

  useEffect(() => {
    if (!notesLoaded) return;
    const ids = new Set((notes ?? []).flatMap((note) => (note.id ? [note.id] : [])));
    tabsStore.getState().close((tab) => tab.kind === 'note' && !ids.has(tab.id));
  }, [notesLoaded, notes, tabsStore]);

  useEffect(() => {
    if (!charactersLoaded) return;
    const ids = new Set(
      characterTrees.flatMap((tree) => tree.entries.flatMap((entry) => entry.id ?? [])),
    );
    tabsStore.getState().close((tab) => tab.kind === 'character' && !ids.has(tab.id));
  }, [charactersLoaded, characterTrees, tabsStore]);

  const nameOf = (tab: Tab) => {
    if (tab.kind === 'character') return characters.get(tab.id) ?? t('tabs.untitledCharacter');
    if (tab.kind === 'note') {
      const note = notes?.find((candidate) => candidate.id === tab.id);
      if (!note) return t('tabs.untitledNote');
      return !isNoteMarkdown(note.path)
        ? note.path.slice(note.path.lastIndexOf('/') + 1)
        : note.name;
    }
    if (!canNavigate) return t('tabs.board');
    return scenes.get(tab.id)?.name ?? t('tabs.untitledScene');
  };

  const show = (tab: Tab) => {
    tabsStore.getState().activate(tabKey(tab), { focus: true });
    if (tab.kind === 'scene') showScene(tab.id);
  };

  const choosesScenes = isAdmin && canNavigate;
  const isLocked = (tab: Tab) =>
    tab.kind === 'scene' && (!choosesScenes || tab.id === playersSceneId);
  const isPinned = (tab: Tab) => isLocked(tab) || !!tab.pinned;

  const lockedSceneId = useRef<string>(undefined);
  const showLockedScene = useEffectEvent((sceneId: string) => showScene(sceneId));
  useEffect(() => {
    // A popout shows only the scenes opened in it.
    if (!choosesScenes || !playersSceneId || isStandaloneWindow()) return;
    const state = tabsStore.getState();
    const key = tabKey({ kind: 'scene', id: playersSceneId });
    // The players' scene keeps its locked tab: activating another scene replaces it there.
    const previous = lockedSceneId.current;
    lockedSceneId.current = playersSceneId;
    if (previous && previous !== playersSceneId && state.swapScene(previous, playersSceneId)) {
      showLockedScene(playersSceneId);
    }
    state.open('scene', playersSceneId, { preview: false, activate: false });
    state.arrange((tab) => tabKey(tab) === key);
  }, [choosesScenes, playersSceneId, tabsStore]);
  const lockedCount = tabs.filter(isLocked).length;
  const pinnedCount = tabs.filter(isPinned).length;

  const togglePin = (tab: Tab) => {
    const state = tabsStore.getState();
    state.setPinned(tabKey(tab), !tab.pinned);
    state.arrange(isLocked);
  };

  // A popout has no sidebar to open anything from, so it always keeps a tab.
  const keepsLastTab = isStandaloneWindow();
  const closeWhere = (predicate: (tab: Tab, index: number) => boolean) => {
    const closes = (tab: Tab) => !isLocked(tab) && predicate(tab, tabs.indexOf(tab));
    const kept =
      keepsLastTab && tabs.every(closes)
        ? (tabs.find((tab) => tabKey(tab) === activeKey) ?? tabs[0])
        : undefined;
    const next = tabsStore.getState().close((tab) => tab !== kept && closes(tab));
    if (next) show(next);
  };
  const close = (tab: Tab) => closeWhere((other) => tabKey(other) === tabKey(tab));
  const closeUnpinned = (predicate: (tab: Tab, index: number) => boolean) =>
    closeWhere((tab, index) => !isPinned(tab) && predicate(tab, index));

  const cycle = useEffectEvent((step: 1 | -1) => {
    const { tabs: open, activeKey: current } = tabsStore.getState();
    if (open.length < 2) return;
    const index = open.findIndex((tab) => tabKey(tab) === current);
    show(open[(index + step + open.length) % open.length]);
  });

  // Browsers usually keep Ctrl+Tab, so Alt+PageDown/PageUp work too; captured before the board or an editor sees them.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = cycleStep(event);
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      cycle(step);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!activeKey) return;
    barRef.current
      ?.querySelector(`[data-tab="${CSS.escape(activeKey)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeKey]);

  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const dragged = useRef<Tab | null>(null);
  const [menu, setMenu] = useState<(ContextMenuPosition & { index: number }) | null>(null);
  const menuTab = menu && tabs[menu.index];

  // Its one tab cannot be closed, so a popout shows no tab bar until it has more.
  if (keepsLastTab && tabs.length < 2) return null;

  return (
    <div
      ref={barRef}
      className={classes.bar}
      role="tablist"
      aria-label={t('tabs.label')}
      onWheel={(event) => {
        if (event.deltaY !== 0 && event.deltaX === 0)
          event.currentTarget.scrollLeft += event.deltaY;
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(DRAG_DATA_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        // Firefox can target the text node instead of its element.
        const element =
          event.target instanceof Element ? event.target : (event.target as Node).parentElement;
        const target = element?.closest<HTMLElement>('[data-tab-index]');
        const index = target ? Number(target.dataset.tabIndex) : tabs.length;
        const [min, max] = dragged.current?.pinned
          ? [lockedCount, pinnedCount]
          : [pinnedCount, tabs.length];
        setDropIndex(Math.min(Math.max(index, min), max));
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        const key = event.dataTransfer.getData(DRAG_DATA_TYPE);
        const from = tabs.findIndex((tab) => tabKey(tab) === key);
        if (from >= 0 && dropIndex !== null) {
          tabsStore.getState().reorder(key, dropIndex > from ? dropIndex - 1 : dropIndex);
        }
        setDropIndex(null);
      }}
    >
      {tabs.map((tab, index) => {
        const key = tabKey(tab);
        const isActive = key === activeKey;
        const name = nameOf(tab);
        return (
          <div
            // Who cannot choose scenes has one scene tab, which the server moves: kept, so it does not flicker.
            key={tab.kind === 'scene' && !canNavigate ? 'scene' : key}
            data-tab={key}
            data-tab-index={index}
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            title={name}
            draggable={!isLocked(tab)}
            className={mergeClasses(
              classes.tab,
              isActive && classes.active,
              dropIndex === index && classes.dropBefore,
            )}
            onClick={() => show(tab)}
            onDoubleClick={() => tabsStore.getState().keep(key)}
            onMouseDown={(event) => {
              if (event.button === 1) event.preventDefault();
            }}
            onAuxClick={(event) => {
              if (event.button === 1 && !isPinned(tab)) close(tab);
            }}
            onKeyDown={(event) => {
              let sibling: Element | null = null;
              if (event.key === 'ArrowRight') sibling = event.currentTarget.nextElementSibling;
              if (event.key === 'ArrowLeft') sibling = event.currentTarget.previousElementSibling;
              if (event.key === 'Enter' || event.key === ' ') show(tab);
              else if (event.key === 'Delete') {
                if (!isPinned(tab)) close(tab);
              } else if (sibling?.getAttribute('role') === 'tab') (sibling as HTMLElement).focus();
              else return;
              event.preventDefault();
            }}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData(DRAG_DATA_TYPE, key);
              dragged.current = tab;
            }}
            onDragEnd={() => {
              dragged.current = null;
              setDropIndex(null);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              const { left, bottom } = event.currentTarget.getBoundingClientRect();
              // Opened by keyboard (Shift+F10, the menu key), the event has no pointer position.
              const fromKeyboard = event.clientX === 0 && event.clientY === 0;
              setMenu({
                x: fromKeyboard ? left : event.clientX,
                y: fromKeyboard ? bottom : event.clientY,
                index,
              });
            }}
          >
            <span className={classes.icon}>
              {tab.kind === 'scene' && <ImageRegular />}
              {tab.kind === 'note' &&
                (isNoteImage(notes?.find((note) => note.id === tab.id)?.path ?? '.md') ? (
                  <ImageRegular />
                ) : (
                  <DocumentTextRegular />
                ))}
              {tab.kind === 'character' && <ContactCardRegular />}
            </span>
            <span
              className={mergeClasses(
                classes.label,
                tab.preview && classes.preview,
                // The one scene tab of who cannot choose follows the players: it reaches a newly activated scene just after the room does.
                tab.kind === 'scene' &&
                  (!choosesScenes || tab.id === playersSceneId) &&
                  classes.playersScene,
              )}
            >
              {name}
            </span>
            {tab.kind === 'scene' && <SceneAudioIndicator sceneId={tab.id} />}
            {isLocked(tab) ? (
              <span
                className={classes.pin}
                role="img"
                aria-label={t('tabs.pinned')}
                title={t('tabs.pinned')}
              >
                <PinRegular />
              </span>
            ) : tab.pinned ? (
              <Button
                className={mergeClasses(classes.close, classes.closeVisible)}
                appearance="subtle"
                size="small"
                icon={{ className: classes.buttonIcon, children: <PinRegular /> }}
                aria-label={t('tabs.unpin', { name })}
                title={t('tabs.unpin', { name })}
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  togglePin(tab);
                }}
              />
            ) : (
              <Button
                className={mergeClasses(classes.close, isActive && classes.closeVisible)}
                appearance="subtle"
                size="small"
                icon={{ className: classes.buttonIcon, children: <DismissRegular /> }}
                aria-label={t('tabs.close', { name })}
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  close(tab);
                }}
              />
            )}
          </div>
        );
      })}
      <div
        className={mergeClasses(classes.rest, dropIndex === tabs.length && classes.dropBefore)}
      />
      <ContextMenu
        position={menu}
        onClose={() => setMenu(null)}
      >
        {menuTab && (
          <>
            <MenuItem
              disabled={isLocked(menuTab)}
              onClick={() => close(menuTab)}
            >
              {t('tabs.menu.close')}
            </MenuItem>
            <MenuItem
              disabled={!tabs.some((tab) => tab !== menuTab && !isPinned(tab))}
              onClick={() => closeUnpinned((tab) => tab !== menuTab)}
            >
              {t('tabs.menu.closeOthers')}
            </MenuItem>
            <MenuItem
              disabled={!tabs.slice(menu.index + 1).some((tab) => !isPinned(tab))}
              onClick={() => closeUnpinned((_, index) => index > menu.index)}
            >
              {t('tabs.menu.closeRight')}
            </MenuItem>
            {!keepsLastTab && (
              <MenuItem onClick={() => closeUnpinned(() => true)}>
                {t('tabs.menu.closeAll')}
              </MenuItem>
            )}
            {menuTab.kind === 'scene' && choosesScenes && (
              <>
                <MenuDivider />
                <SceneActionMenuItems
                  sceneId={menuTab.id}
                  onSummon={() => summon(menuTab.id, nameOf(menuTab))}
                />
              </>
            )}
            {menuTab.kind === 'character' && (
              <>
                <MenuDivider />
                <MenuItem
                  icon={<ArrowDownloadRegular />}
                  onClick={() => exportCharacter.mutate(menuTab.id)}
                >
                  {t('characters.export')}
                </MenuItem>
              </>
            )}
            {(menuTab.kind !== 'scene' || canNavigate) && (
              <>
                <MenuDivider />
                <OpenInNewWindowMenuItem
                  kind={menuTab.kind}
                  id={menuTab.id}
                />
                <MenuDivider />
                <CopyLinkMenuItem
                  kind={menuTab.kind}
                  id={menuTab.id}
                />
                {!isStandaloneWindow() && (
                  <MenuItem
                    icon={<TextBulletListTreeRegular />}
                    onClick={() => revealTab(menuTab)}
                  >
                    {t('tabs.menu.reveal')}
                  </MenuItem>
                )}
              </>
            )}
            {!isLocked(menuTab) && (
              <>
                <MenuDivider />
                <MenuItem onClick={() => togglePin(menuTab)}>
                  {t(isPinned(menuTab) ? 'tabs.menu.unpin' : 'tabs.menu.pin')}
                </MenuItem>
              </>
            )}
          </>
        )}
      </ContextMenu>
    </div>
  );
}
