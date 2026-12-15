import { useNotes } from '@client/api/notes';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useCharacterTrees } from '@client/features/characters/api/characters';
import { folderNames } from '@client/features/notes/utils/notesTree';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import {
  isStandaloneWindow,
  type Tab,
  tabKey,
  type TabRef,
  useTabs,
  useTabsStore,
} from '@client/stores/tabs';
import { isNoteMarkdown, isRoomAdmin, RolePermission } from '@fumblevtt/shared';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';

function cycleStep(event: KeyboardEvent): 1 | -1 | 0 {
  if (event.ctrlKey && !event.altKey && event.key === 'Tab') return event.shiftKey ? -1 : 1;
  if (!event.altKey || event.ctrlKey) return 0;
  if (event.key === 'PageDown') return 1;
  if (event.key === 'PageUp') return -1;
  return 0;
}

/** The open scenes, notes and sheets: what they are called, and closing, pinning and showing them. */
export function useOpenItems() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const tabsStore = useTabsStore();
  const tabs = useTabs((state) => state.tabs);
  const activeKey = useTabs((state) => state.activeKey);
  const recent = useTabs((state) => state.recent);
  const { showScene, openScene } = useSceneTabs();

  const { data: me } = usePlayerProfile(roomId);
  const isAdmin = isRoomAdmin(me?.permission);
  const canNavigate = useCan(roomId)(RolePermission.NavigateScenes);
  const scenes = useSceneItems(roomId, { enabled: canNavigate });
  const playersSceneId = useRoom(roomId).data?.activeSceneId;
  const { data: notes, isSuccess: notesLoaded } = useNotes(roomId);
  const { data: characterTrees, isSuccess: charactersLoaded } = useCharacterTrees(roomId);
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

  const noteOf = (id: string) => notes?.find((candidate) => candidate.id === id);

  const nameOf = (tab: TabRef) => {
    if (tab.kind === 'character') return characters.get(tab.id) ?? t('tabs.untitledCharacter');
    if (tab.kind === 'note') {
      const note = noteOf(tab.id);
      if (!note) return t('tabs.untitledNote');
      return !isNoteMarkdown(note.path)
        ? note.path.slice(note.path.lastIndexOf('/') + 1)
        : note.name;
    }
    if (!canNavigate) return t('tabs.board');
    return scenes.get(tab.id)?.name ?? t('tabs.untitledScene');
  };

  /** Where a note lies, as its breadcrumb in the note header did. */
  const pathOf = (tab: TabRef) => {
    const note = tab.kind === 'note' ? noteOf(tab.id) : undefined;
    return [...(note ? folderNames(note.path) : []), nameOf(tab)].join(' / ');
  };

  /** Undefined until the note is loaded. */
  const notePathOf = (tab: TabRef) => (tab.kind === 'note' ? noteOf(tab.id)?.path : undefined);

  const exists = (tab: TabRef) => {
    if (tab.kind === 'note') return !!noteOf(tab.id);
    if (tab.kind === 'character') return characters.has(tab.id);
    return canNavigate && scenes.has(tab.id);
  };

  const show = (tab: Tab) => {
    tabsStore.getState().activate(tabKey(tab), { focus: true });
    if (tab.kind === 'scene') showScene(tab.id);
  };

  const reopen = (tab: TabRef) => {
    if (tab.kind === 'scene') openScene(tab.id, { preview: false });
    else tabsStore.getState().open(tab.kind, tab.id, { preview: false, focus: true });
  };

  const choosesScenes = isAdmin && canNavigate;
  // Who cannot choose scenes has only the one the players are on.
  const isPlayersScene = (tab: Tab) =>
    tab.kind === 'scene' && (!choosesScenes || tab.id === playersSceneId);
  // A popout has no sidebar to open anything from, so it always keeps a tab.
  const keepsLastTab = isStandaloneWindow();
  const isLocked = (tab: Tab) => isPlayersScene(tab) || (keepsLastTab && tabs.length === 1);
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

  const togglePin = (tab: Tab) => {
    const state = tabsStore.getState();
    state.setPinned(tabKey(tab), !tab.pinned);
    state.arrange(isPlayersScene);
  };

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

  return {
    tabs,
    active: tabs.find((tab) => tabKey(tab) === activeKey),
    recent: recent.filter(exists),
    canNavigate,
    choosesScenes,
    keepsLastTab,
    nameOf,
    pathOf,
    notePathOf,
    isPlayersScene,
    isLocked,
    isPinned,
    show,
    reopen,
    keep: (tab: Tab) => tabsStore.getState().keep(tabKey(tab)),
    move: (tab: Tab, toIndex: number) => tabsStore.getState().reorder(tabKey(tab), toIndex),
    togglePin,
    close,
    closeUnpinned,
  };
}

export type OpenItems = ReturnType<typeof useOpenItems>;
