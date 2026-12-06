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
import { Button, makeStyles, Spinner, tokens } from '@fluentui/react-components';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteTabs } from '@client/features/notes/components/NoteTabs';
import { CharacterTabs } from '@client/features/characters/components/CharacterTabs';
import { useSidebarPanels } from '../hooks/useSidebarPanels';
import { useAudioStore } from '@client/features/audio/stores/audio';
import { isSidePanel, type SidePanelBoard } from '@client/lib/sidePanels';
import { useDrawerStore } from '@client/stores/drawer';
import { DRAWER_PANEL_DRAG_TYPE, DrawerPanelSidebar, SideDrawer } from './SideDrawer';
import { TabBar } from './TabBar';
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
const RIGHT_DROP_ZONE_WIDTH = 32;

const useStyles = makeStyles({
  board: { flex: 1, position: 'relative' },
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
  scene: {
    position: 'relative',
    isolation: 'isolate',
    maxWidth: '100%',
    flex: 1,
    minWidth: 0,
    flexDirection: 'column',
    display: 'flex',
    overflow: 'auto',
  },
  rightDropTarget: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: `${RIGHT_DROP_ZONE_WIDTH}px`,
    borderLeft: `2px solid ${tokens.colorBrandStroke1}`,
    backgroundColor: `color-mix(in srgb, ${tokens.colorBrandBackground} 18%, transparent)`,
    pointerEvents: 'none',
    zIndex: tokens.zIndexOverlay,
  },
});

export function BoardWorkspace({ standalone }: { standalone: boolean }) {
  const { socket, sceneId: joinedSceneId } = useRoomSocket();
  const roomId = useRoomId();
  const classes = useStyles();
  const { t } = useTranslation();
  const movePanel = useDrawerStore((state) => state.movePanel);
  const [isRightDropTarget, setIsRightDropTarget] = useState(false);

  const { data: user } = usePlayerProfile(roomId);
  const isAdmin = isRoomAdmin(user?.permission);
  const can = useCan(roomId);
  const canDraw = can(RolePermission.Draw);
  const canNavigate = can(RolePermission.NavigateScenes);
  const hasVisibleRightPanel = useSidebarPanels('right').length > 0;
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
        <SideDrawer
          side="left"
          board={board}
        />
      )}

      <div
        className={classes.scene}
        onDragOver={(event) => {
          if (hasVisibleRightPanel || !event.dataTransfer.types.includes(DRAWER_PANEL_DRAG_TYPE)) {
            setIsRightDropTarget(false);
            return;
          }
          const right = event.currentTarget.getBoundingClientRect().right;
          if (event.clientX < right - RIGHT_DROP_ZONE_WIDTH) {
            setIsRightDropTarget(false);
            return;
          }
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setIsRightDropTarget(true);
        }}
        onDragLeave={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          )
            return;
          setIsRightDropTarget(false);
        }}
        onDrop={(event) => {
          if (hasVisibleRightPanel) return;
          const panel = event.dataTransfer.getData(DRAWER_PANEL_DRAG_TYPE);
          if (!isSidePanel(panel)) return;
          const right = event.currentTarget.getBoundingClientRect().right;
          if (event.clientX < right - RIGHT_DROP_ZONE_WIDTH) return;
          event.preventDefault();
          setIsRightDropTarget(false);
          movePanel(panel, 'right');
        }}
      >
        <TabBar />
        {isRightDropTarget && <div className={classes.rightDropTarget} />}
        <BoardToaster />
        <div
          className={classes.board}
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
      </div>
      {!standalone && (
        <>
          <SideDrawer
            side="right"
            board={board}
          />
          <DrawerPanelSidebar side="right" />
        </>
      )}
    </>
  );
}
