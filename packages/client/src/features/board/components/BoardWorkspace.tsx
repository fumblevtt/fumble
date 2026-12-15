import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useSceneAudio, useSceneAudioMutation } from '@client/api/audio';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomState } from '@client/api/room/useRoomState';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { BoardToaster } from '@client/components/Toast/ToastProvider';
import { showToast } from '@client/components/Toast/toast.service';
import { getActiveTab, useTabsStore } from '@client/stores/tabs';
import { isSaveShortcut } from '@client/utils/keyboard';
import { displayName, isRoomAdmin, RolePermission, WebsocketEvents } from '@fumblevtt/shared';
import { Button, makeStyles, mergeClasses, Spinner, tokens } from '@fluentui/react-components';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteTabs } from '@client/features/notes/components/NoteTabs';
import { CharacterTabs } from '@client/features/characters/components/CharacterTabs';
import { useAudioStore } from '@client/features/audio/stores/audio';
import type { SidePanelBoard } from '@client/lib/sidePanels';
import { useDrawerStore } from '@client/stores/drawer';
import { SideDrawer, useNarrowLayout } from './SideDrawer';
import { ContentCard } from './ContentCard';
import { useSceneTabSync } from '@client/hooks/useSceneTabs';
import { ConnectionBanner } from './ConnectionBanner';
import type { CanvasView } from '@drawback/canvas';
import { useRingRgb, useUserRgb } from '@client/utils/userAppearance';
import { useSearch } from '@tanstack/react-router';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useTokenPlacement } from '../hooks/useTokenPlacement';
import { applyBoardActor } from '../neo/boardEditor';
import { SceneEditors } from '../neo/sceneEditors';
import { useBoardLinks } from '../neo/useBoardLinks';
import { useBoardSync } from '../neo/useBoardSync';
import { Board } from './Board';

const AUDIO_DRAG_TYPE = 'application/x-fumblevtt-audio-item';

const useStyles = makeStyles({
  // Positions a drawer that lies over the content in a narrow window.
  dock: { position: 'relative', display: 'flex', flexShrink: 0 },
  main: { display: 'flex', flex: 1, minWidth: 0 },
  // A gap and rounded corners only toward the rail or a drawer; at the window's edges the content runs flush.
  gapLeft: { paddingLeft: tokens.spacingHorizontalS },
  gapRight: { paddingRight: tokens.spacingHorizontalS },
  // Scenes, notes and sheets alike sit in one raised card, so the content stands out from the chrome.
  card: {
    position: 'relative',
    isolation: 'isolate',
    display: 'flex',
    flex: 1,
    flexDirection: 'column',
    minWidth: 0,
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  cardLeft: {
    borderTopLeftRadius: tokens.borderRadiusXLarge,
    borderBottomLeftRadius: tokens.borderRadiusXLarge,
  },
  cardRight: {
    borderTopRightRadius: tokens.borderRadiusXLarge,
    borderBottomRightRadius: tokens.borderRadiusXLarge,
  },
  content: { flex: 1, minHeight: 0, position: 'relative' },
  loading: {
    position: 'absolute',
    inset: 0,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneLayer: { position: 'absolute', inset: 0, zIndex: 1 },
  note: { position: 'absolute', inset: 0, zIndex: 1001 },
});

export function BoardWorkspace({ standalone }: { standalone: boolean }) {
  const { socket, sceneId: joinedSceneId } = useRoomSocket();
  const roomId = useRoomId();
  const classes = useStyles();
  const { t } = useTranslation();
  const narrow = useNarrowLayout();
  const besideRail = !standalone;
  const besideLeftDrawer = useDrawerStore((state) => state.leftOpen) && besideRail && !narrow;
  const besideRightDrawer = useDrawerStore((state) => state.rightOpen) && !standalone && !narrow;

  const { data: user } = usePlayerProfile(roomId);
  const isAdmin = isRoomAdmin(user?.permission);
  const can = useCan(roomId);
  const canDraw = can(RolePermission.Draw);
  const canNavigate = can(RolePermission.NavigateScenes);
  const { data: state, error: stateError, refetch } = useRoomState(roomId, joinedSceneId);
  const { data: room } = useRoom(roomId);

  const sceneId = state?.sceneId;
  const audioStore = useAudioStore();
  const { data: sceneTracks = [] } = useSceneAudio(roomId, isAdmin ? (sceneId ?? null) : null);
  const sceneTrackIds = sceneTracks.map((track) => track.trackId);
  const sceneAudio = useSceneAudioMutation(roomId);
  const onAudioDragOver = (event: React.DragEvent) => {
    if (!isAdmin || !audioStore.getState().dragged?.some(({ item }) => item.id)) return;
    if (!event.dataTransfer.types.includes(AUDIO_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
  };
  const onAudioDrop = (event: React.DragEvent) => {
    const trackIds = (audioStore.getState().dragged ?? []).flatMap(({ item }) =>
      item.id && !sceneTrackIds.includes(item.id) ? [item.id] : [],
    );
    if (!isAdmin || !sceneId || !trackIds.length) return;
    if (!event.dataTransfer.types.includes(AUDIO_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    sceneAudio.mutate(
      { sceneId, trackIds: [...sceneTrackIds, ...trackIds] },
      {
        onError: (error) =>
          showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message }),
      },
    );
  };

  const [editors] = useState(() => new SceneEditors(roomId));
  const editor = state ? editors.get(state.sceneId, state.document) : undefined;
  const view = useRef<CanvasView | undefined>(undefined);
  const { data: users } = useRoomUsers(roomId);
  const userRgb = useUserRgb();
  const ringRgb = useRingRgb();
  const cssOf = ({ r, g, b }: { r: number; g: number; b: number }) => `rgb(${r}, ${g}, ${b})`;
  const colorOfUser = (userId: string) => {
    const other = users?.find((candidate) => candidate.id === userId);
    return cssOf(userRgb(other ?? { name: userId }));
  };
  const ownColor = user ? cssOf(userRgb(user)) : 'rgb(0, 120, 212)';

  useEffect(() => {
    if (import.meta.env.DEV) Reflect.set(window, '__fumbleBoard', editor);
  }, [editor]);

  const userId = user?.id;
  const role = user?.permission ?? null;
  useEffect(() => {
    if (editor && userId) applyBoardActor(editor, { userId, role, canDraw });
  }, [editor, userId, role, canDraw]);

  useEffect(() => {
    if (!editor) return;
    const syncZenMode = () => useDrawerStore.getState().setZenMode(editor.modes.presentation().zen);
    syncZenMode();
    return editor.modes.subscribe(syncZenMode);
  }, [editor]);

  const sync = useBoardSync({
    editor,
    presence: { name: user ? displayName(user) : '', color: ownColor },
    pingColor: colorOfUser,
  });
  const [mountedSceneId, setMountedSceneId] = useState<string | undefined>(undefined);
  const focusElement = useSearch({
    strict: false,
    select: (search) => (typeof search.element === 'string' ? search.element : undefined),
  });
  useBoardLinks({ editor, sceneId, sceneTrackIds, mountedSceneId, focusElement });

  const tokenPlacement = useTokenPlacement({
    editor,
    view: () => view.current,
    userId: user?.id,
    enabled: isAdmin,
  });

  const choosesScenes = isAdmin && canNavigate;
  useSceneTabSync(sceneId, { onlyScene: !choosesScenes });

  const tabsStore = useTabsStore();
  const saveScene = useEffectEvent(() => {
    // A shown note saves itself.
    if (!isAdmin || getActiveTab(tabsStore.getState())?.kind === 'note') return;
    socket
      .timeout(5000)
      .emit(WebsocketEvents.SCENE_SAVE, (error, saved) =>
        showToast(
          !error && saved
            ? { intent: 'success', title: t('board.save.saved') }
            : { intent: 'error', title: t('board.save.failed') },
        ),
      );
  });
  const toggleZenMode = useEffectEvent(() => {
    if (!editor?.commands.has('core.zen.toggle')) return;
    Promise.resolve(editor.commands.execute('core.zen.toggle')).catch((error: unknown) =>
      editor.events.reportError(
        error instanceof Error ? error : new Error(String(error)),
        'command core.zen.toggle',
      ),
    );
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F11' && event.shiftKey) {
        event.preventDefault();
        toggleZenMode();
        return;
      }
      if (!isSaveShortcut(event)) return;
      event.preventDefault();
      event.stopPropagation();
      saveScene();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
  const board: SidePanelBoard = {
    sceneId: state?.sceneId,
    activeSceneId: room?.activeSceneId,
    placeToken: tokenPlacement.placeToken,
    placePlayerToken: tokenPlacement.placePlayerToken,
  };
  return (
    <>
      {!standalone && (
        <div className={classes.dock}>
          <SideDrawer
            side="left"
            board={board}
            overlay={narrow}
          />
        </div>
      )}
      <div
        className={mergeClasses(
          classes.main,
          besideLeftDrawer && classes.gapLeft,
          besideRightDrawer && classes.gapRight,
        )}
      >
        <ContentCard
          className={mergeClasses(
            classes.card,
            besideRail && classes.cardLeft,
            besideRightDrawer && classes.cardRight,
          )}
        >
          <BoardToaster />
          <div
            className={classes.content}
            onDragOverCapture={onAudioDragOver}
            onDropCapture={onAudioDrop}
          >
            {stateError && !state ? (
              <div role="alert">
                <span>{t('board.loadFailed')}</span>
                <Button onClick={() => void refetch()}>{t('common.refresh')}</Button>
              </div>
            ) : !user ? (
              <Spinner
                className={classes.loading}
                label={t('common.loading')}
              />
            ) : (
              <>
                {/* Over the scenes, not instead of them: unmounted, they would be shown again from scratch. */}
                {!sceneId && (
                  <Spinner
                    className={classes.loading}
                    label={t('common.loading')}
                  />
                )}
                {editor && sceneId && (
                  <div className={classes.sceneLayer}>
                    <Board
                      key={sceneId}
                      editor={editor}
                      sceneId={sceneId}
                      role={user.permission}
                      ringRgb={ringRgb}
                      ping={sync.ping}
                      pingColor={ownColor}
                      onMount={(mounted) => {
                        view.current = mounted;
                        // Before the effect above gets to it: a first view fits what this user may see.
                        applyBoardActor(editor, { userId: user.id, role, canDraw });
                        editors.restoreViewport(sceneId);
                        setMountedSceneId(sceneId);
                      }}
                      onDragOver={isAdmin ? tokenPlacement.onTokenDragOver : undefined}
                      onDrop={isAdmin ? tokenPlacement.onTokenDrop : undefined}
                    />
                  </div>
                )}
              </>
            )}
            <NoteTabs className={classes.note} />
            <CharacterTabs className={classes.note} />
            <ConnectionBanner />
          </div>
        </ContentCard>
      </div>
      {!standalone && (
        <div className={classes.dock}>
          <SideDrawer
            side="right"
            board={board}
            overlay={narrow}
          />
        </div>
      )}
    </>
  );
}
