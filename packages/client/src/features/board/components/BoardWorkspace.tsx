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
import { MainMenu } from '@excalidraw/excalidraw';
import { useThemeStore } from '@client/stores/theme';
import {
  isRoomAdmin,
  type Layers,
  Permission,
  DEFAULT_SCENE_SETTINGS,
  RolePermission,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { Button, makeStyles, mergeClasses, Spinner, tokens } from '@fluentui/react-components';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteTabs } from '@client/features/notes/components/NoteTabs';
import { CharacterTabs } from '@client/features/characters/components/CharacterTabs';
import { useSidebarPanels } from '../hooks/useSidebarPanels';
import { useAudioTreeStore } from '@client/features/audio/stores/audioTree';
import { isSidePanel, type SidePanelBoard } from '@client/lib/sidePanels';
import { useDrawerStore } from '@client/stores/drawer';
import { DRAWER_PANEL_DRAG_TYPE, DrawerPanelSidebar, SideDrawer } from './SideDrawer';
import { TabBar } from './TabBar';
import { useSceneTabSync } from '@client/hooks/useSceneTabs';
import { ConnectionBanner } from './ConnectionBanner';
import { type BoardEditor, ExcalidrawPlus } from '../excalidraw/ExcalidrawPlus';
import { composePlugins } from '../excalidraw/plugin';
import { useBoardSync } from '../hooks/useBoardSync';
import { useSceneStore } from '../hooks/useSceneStore';
import { useSceneSync } from '../hooks/useSceneSync';
import { useTokenPlacement } from '../hooks/useTokenPlacement';
import type { BoardViewer } from '../plugins/editRights';
import { useEditRightsPlugin } from '../plugins/useEditRightsPlugin';
import { useLayersPlugin } from '../plugins/useLayersPlugin';
import { useLinksPlugin } from '../plugins/useLinksPlugin';
import { useRoleUiPlugin } from '../plugins/useRoleUiPlugin';
import { useSceneSettingsPlugin } from '../plugins/useSceneSettingsPlugin';
import { useTokensPlugin } from '../plugins/useTokensPlugin';
import { useWorkspacePlugin } from '../plugins/useWorkspacePlugin';
import { indexTokenFiles, useTokenFiles } from '../utils/tokens';
import { UserPings } from './UserPings';
import { UserPointers } from './UserPointers';

const STATS_PANELS = { generalStats: 1, elementProperties: 2 } as const;
/** Recently shown scenes stay mounted (hidden), keeping their undo history and viewport. */
const MAX_MOUNTED_SCENES = 5;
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
  // Not `display: none`: Excalidraw would measure an empty viewport and flash it when shown again.
  hiddenScene: { visibility: 'hidden', pointerEvents: 'none', zIndex: 0 },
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

function ToggleTheme() {
  const theme = useThemeStore((state) => state.theme);
  return (
    <MainMenu.DefaultItems.ToggleTheme
      allowSystemTheme
      theme={theme}
    />
  );
}

export function BoardWorkspace({ activeLayer }: { activeLayer: Layers }) {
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
  const audioTree = useAudioTreeStore();
  const { data: sceneTrackIds = [] } = useSceneAudio(roomId, isAdmin ? (sceneId ?? null) : null);
  const sceneAudio = useSceneAudioMutation(roomId);
  const onAudioDragOver = (event: React.DragEvent) => {
    if (!isAdmin || !audioTree.getState().dragged?.id) return;
    if (!event.dataTransfer.types.includes(AUDIO_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
  };
  const onAudioDrop = (event: React.DragEvent) => {
    const trackId = audioTree.getState().dragged?.id;
    if (!isAdmin || !sceneId || !trackId || sceneTrackIds.includes(trackId)) return;
    if (!event.dataTransfer.types.includes(AUDIO_DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    sceneAudio.mutate(
      { sceneId, trackIds: [...sceneTrackIds, trackId] },
      {
        onError: (error) =>
          showToast({ intent: 'error', title: t('audio.errors.save'), text: error.message }),
      },
    );
  };

  const [mountedSceneIds, setMountedSceneIds] = useState<string[]>([]);
  const [editors, setEditors] = useState<Record<string, BoardEditor>>({});
  if (sceneId && mountedSceneIds[0] !== sceneId) {
    const mounted = [sceneId, ...mountedSceneIds.filter((id) => id !== sceneId)].slice(
      0,
      MAX_MOUNTED_SCENES,
    );
    setMountedSceneIds(mounted);
    setEditors((prev) =>
      Object.fromEntries(mounted.flatMap((id) => (prev[id] ? [[id, prev[id]]] : []))),
    );
  }
  const editor = sceneId ? editors[sceneId] : undefined;
  const api = editor?.api ?? null;

  // The board may have been resized while the editor was hidden.
  useEffect(() => {
    api?.refresh();
  }, [api]);

  const { store: scene, tokenElements, tokensChanged } = useSceneStore(state);
  const tokenFiles = useTokenFiles(tokenElements);
  const boardSync = useBoardSync();
  const viewer = useMemo<BoardViewer>(
    () => ({
      userId: user?.id,
      canDraw,
      canEditAll: isAdmin && canDraw,
      canManageTokens: isAdmin,
      canMoveOwnTokens: user?.permission === Permission.Player,
    }),
    [user?.id, user?.permission, canDraw, isAdmin],
  );

  const editRights = useEditRightsPlugin({ viewer, stored: scene.get, api });
  const tokenImages = useTokensPlugin({ tokenFiles, stored: scene.get });
  const layers = useLayersPlugin({ activeLayer, userId: user?.id });
  const links = useLinksPlugin({ sceneId, api });
  const roleUi = useRoleUiPlugin({ isAdmin, canDraw });
  const settings = useSceneSettingsPlugin({ api, state, isAdmin });
  const workspace = useWorkspacePlugin({ api, stored: scene.get, boardSync });
  const plugins = useMemo(
    () =>
      composePlugins([editRights, tokenImages, layers, links, roleUi, settings.plugin, workspace]),
    [editRights, tokenImages, layers, links, roleUi, settings.plugin, workspace],
  );

  const sync = useSceneSync({ api, state, plugins, scene, tokensChanged, boardSync, activeLayer });
  const tokenPlacement = useTokenPlacement({
    api,
    activeLayer,
    userId: user?.id,
    enabled: isAdmin,
    focus: editor?.focus,
  });

  const choosesScenes = isAdmin && canNavigate;
  useSceneTabSync(sceneId, { onlyScene: !choosesScenes });

  const tabsStore = useTabsStore();
  const saveScene = useEffectEvent(() => {
    // A shown note saves itself.
    if (getActiveTab(tabsStore.getState())?.kind === 'note') return;
    boardSync.flush();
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
    if (api) api.updateScene({ appState: { zenModeEnabled: !api.getAppState().zenModeEnabled } });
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
      <SideDrawer
        side="left"
        board={board}
      />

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
              {mountedSceneIds.map((id) => {
                const isShown = id === sceneId;
                return (
                  <div
                    key={id}
                    className={mergeClasses(classes.sceneLayer, !isShown && classes.hiddenScene)}
                    onDragOverCapture={
                      isShown && isAdmin ? tokenPlacement.onTokenDragOver : undefined
                    }
                    onDropCapture={isShown && isAdmin ? tokenPlacement.onTokenDrop : undefined}
                  >
                    <ExcalidrawPlus
                      plugins={plugins}
                      onReady={(ready) => setEditors((prev) => ({ ...prev, [id]: ready }))}
                      // Changes go to the scene the socket is in: the shown one.
                      onElementsChange={isShown ? sync.onElementsChange : undefined}
                      onElementsLive={isShown ? sync.onElementsLive : undefined}
                      onFilesChange={isShown ? sync.onFilesChange : undefined}
                      // Read once on mount, so built only then; the snapshot is applied again once the editor is ready.
                      initialData={() => ({
                        elements:
                          isShown && state
                            ? state.elements.map((element) =>
                                plugins.toBoard(structuredClone(element)),
                              )
                            : [],
                        files:
                          isShown && state
                            ? { ...state.files, ...indexTokenFiles(tokenFiles) }
                            : undefined,
                        appState: {
                          name: t('board.sceneName', { roomId }),
                          gridSize: 50,
                          ...(isShown ? settings.sceneSettings : DEFAULT_SCENE_SETTINGS),
                          ...(isAdmin && {
                            stats: { open: true, panels: STATS_PANELS.generalStats },
                          }),
                        },
                        scrollToContent: true,
                      })}
                    >
                      <MainMenu>
                        <MainMenu.DefaultItems.LoadScene />
                        <MainMenu.DefaultItems.SaveAsImage />
                        <MainMenu.DefaultItems.ClearCanvas />
                        <MainMenu.DefaultItems.Export />
                        <ToggleTheme />
                      </MainMenu>
                    </ExcalidrawPlus>
                  </div>
                );
              })}
            </>
          )}

          <UserPings
            key={`pings:${sceneId}`}
            api={api}
          />
          <UserPointers
            key={`pointers:${sceneId}`}
            api={api}
          />
          <NoteTabs className={classes.note} />
          <CharacterTabs className={classes.note} />
          <ConnectionBanner />
        </div>
      </div>
      <SideDrawer
        side="right"
        board={board}
      />
      <DrawerPanelSidebar side="right" />
    </>
  );
}
