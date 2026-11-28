import { playerClient } from '@client/api/clients/player';
import { useCan } from '@client/api/permissions';
import { usePlayerProfile } from '@client/api/player/useProfile';
import { useSceneAudio, useSceneAudioMutation } from '@client/api/audio';
import { useRoom } from '@client/api/room/useRoom';
import { useRoomState } from '@client/api/room/useRoomState';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { BoardToaster } from '@client/components/Toast/ToastProvider';
import { showToast } from '@client/components/Toast/toast.service';
import { getActiveTab, useTabsStore } from '@client/stores/tabs';
import { isSaveShortcut } from '@client/utils/keyboard';
import { MainMenu } from '@excalidraw/excalidraw';
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import {
  type BinaryFiles,
  type ExcalidrawImperativeAPI,
  type ExcalidrawProps,
} from '@excalidraw/excalidraw/types';
import {
  type CustomData,
  type ElementActions,
  type FileActions,
  type LayeredElement,
  isRoomAdmin,
  type Layers,
  Permission,
  DEFAULT_SCENE_SETTINGS,
  RolePermission,
  type SceneSettings,
  WebsocketEvents,
  tokenFileId,
  isTokenFileId,
} from '@fumblevtt/shared';
import { Button, makeStyles, mergeClasses, Spinner, tokens } from '@fluentui/react-components';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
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
import { createBoardSync } from '../utils/boardSync';
import { ConnectionBanner } from './ConnectionBanner';
import { createElementTweens } from '../utils/elementTweens';
import { ExcalidrawPlus } from './ExcalidrawPlus';
import { RenderCustomStats } from './RenderCustomStats';
import { RenderTopRightUI } from './RenderTopRightUI';
import {
  type BoardViewer,
  useTokenFiles,
  fileIdOf,
  toBoardElement,
  asRemoteElements,
  showFiles,
  showTokens,
  indexTokenFiles,
  renderStoredElements,
} from '../utils/tokens';
import { playerTokenChange } from '../utils/tokenRules';
import { useTokenPlacement } from '../hooks/useTokenPlacement';
import { useAppLinks } from '../hooks/useAppLinks';
import { UserPings } from './UserPings';
import { UserPointers } from './UserPointers';

const STATS_PANELS = { generalStats: 1, elementProperties: 2 } as const;
/** Recently shown scenes stay mounted (hidden), keeping their undo history and viewport. */
const MAX_MOUNTED_SCENES = 5;
const AUDIO_DRAG_TYPE = 'application/x-fumblevtt-audio-item';
const RIGHT_DROP_ZONE_WIDTH = 32;
const EMPTY_ELEMENTS: readonly LayeredElement[] = [];

const MOVE_TOOLS: ReadonlySet<string> = new Set(['selection', 'hand', 'laser']);

const stopEvent = (event: React.SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

function stopDrawingKeys(event: React.KeyboardEvent) {
  if ((event.target as Element).closest('input, textarea, [contenteditable]')) return;
  const key = event.key.toLowerCase();
  const isDelete = key === 'delete' || key === 'backspace';
  const isDuplicate = (event.ctrlKey || event.metaKey) && key === 'd';
  if (isDelete || isDuplicate) stopEvent(event);
}

const useStyles = makeStyles({
  board: { flex: 1, position: 'relative' },
  loading: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneLayer: { position: 'absolute', inset: 0, zIndex: 1 },
  // Not `display: none`: Excalidraw would measure an empty viewport and flash it when shown again.
  hiddenScene: { visibility: 'hidden', pointerEvents: 'none', zIndex: 0 },
  moveOnly: {
    '& .App-toolbar-container, & .App-menu__left': { display: 'none' },
  },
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

export function BoardWorkspace({ activeLayer }: { activeLayer: Layers }) {
  const { socket, sceneId: joinedSceneId } = useRoomSocket();
  const roomId = useRoomId();
  const classes = useStyles();
  const { t, i18n } = useTranslation();
  const movePanel = useDrawerStore((state) => state.movePanel);
  const [isRightDropTarget, setIsRightDropTarget] = useState(false);

  const { data: user } = usePlayerProfile(roomId);
  const isAdmin = isRoomAdmin(user?.permission);
  const can = useCan(roomId);
  const canDraw = can(RolePermission.Draw);
  const canShowPointer = can(RolePermission.ShowPointer);
  const canNavigate = can(RolePermission.NavigateScenes);
  const hasVisibleRightPanel = useSidebarPanels('right').length > 0;

  const changesAll = isAdmin && canDraw;
  const { data: users } = useRoomUsers(roomId);
  const { data: state, error: stateError, refetch } = useRoomState(roomId, joinedSceneId);
  const [tokenChanges, setTokenChanges] = useState<{
    snapshot: unknown;
    elements: readonly LayeredElement[];
  } | null>(null);
  const tokenFiles = useTokenFiles(
    tokenChanges && tokenChanges.snapshot === state
      ? tokenChanges.elements
      : (state?.elements ?? EMPTY_ELEMENTS),
  );
  const viewer = useMemo<BoardViewer>(
    () => ({
      userId: user?.id,
      canEditAll: changesAll,
      canManageTokens: isAdmin,
      canMoveOwnTokens: user?.permission === Permission.Player,
      tokenFiles,
    }),
    [user?.id, user?.permission, changesAll, isAdmin, tokenFiles],
  );
  const currentViewer = useEffectEvent(() => viewer);

  const [settingsChange, setSettingsChange] = useState<{
    snapshot: unknown;
    settings: SceneSettings;
  } | null>(null);
  const sceneSettings: SceneSettings =
    settingsChange && settingsChange.snapshot === state
      ? settingsChange.settings
      : { ...DEFAULT_SCENE_SETTINGS, ...state?.settings };
  const sceneSettingsRef = useRef<SceneSettings>(DEFAULT_SCENE_SETTINGS);
  const appliedStateRef = useRef<unknown>(null);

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
  const [apis, setApis] = useState<
    Record<string, { api: ExcalidrawImperativeAPI; focus: () => void }>
  >({});
  if (sceneId && mountedSceneIds[0] !== sceneId) {
    const mounted = [sceneId, ...mountedSceneIds.filter((id) => id !== sceneId)].slice(
      0,
      MAX_MOUNTED_SCENES,
    );
    setMountedSceneIds(mounted);
    setApis((prev) =>
      Object.fromEntries(mounted.flatMap((id) => (prev[id] ? [[id, prev[id]]] : []))),
    );
  }
  const api = sceneId ? (apis[sceneId]?.api ?? null) : null;
  const { onLinkOpen, onAuxClickCapture, elementLink } = useAppLinks({ sceneId, api });
  const tokenPlacement = useTokenPlacement({
    api,
    activeLayer,
    userId: user?.id,
    enabled: isAdmin,
    focus: sceneId ? apis[sceneId]?.focus : undefined,
  });

  // The board may have been resized while the instance was hidden.
  useEffect(() => {
    api?.refresh();
  }, [api]);

  const filesRef = useRef<BinaryFiles>({});
  const elementsRef = useRef<Record<string, LayeredElement>>({});

  useEffect(() => {
    if (!api) return;

    if (state) {
      filesRef.current = state.files;
      const elements = Object.values(state.elements).map((e) => structuredClone(e));
      elementsRef.current = Object.fromEntries(elements.map((e) => [e.id, e]));
      showFiles(api, Object.values(filesRef.current));

      const settings = { ...DEFAULT_SCENE_SETTINGS, ...state.settings };
      sceneSettingsRef.current = settings;
      api.updateScene({
        elements: asRemoteElements(elements, currentViewer()),
        appState: settings,
        captureUpdate: 'NEVER',
      });
      appliedStateRef.current = state;
      showTokens(api, currentViewer());
    }

    const onSceneSettings = (settings: Partial<SceneSettings>) => {
      const next = { ...sceneSettingsRef.current, ...settings };
      sceneSettingsRef.current = next;
      setSettingsChange({ snapshot: state, settings: next });
      api.updateScene({ appState: next });
    };
    socket.on(WebsocketEvents.SCENE_SETTINGS, onSceneSettings);

    const tweens = createElementTweens();
    let frame: number | null = null;
    const render = () => {
      frame = null;
      const now = performance.now();
      const viewer = currentViewer();
      api.updateScene({
        elements: Object.values(elementsRef.current).map((e) =>
          toBoardElement({ ...e, ...tweens.at(e.id, now) } as LayeredElement, viewer),
        ),
        captureUpdate: 'NEVER',
      });
      if (tweens.prune(now)) frame = requestAnimationFrame(render);
    };

    const onElementEvent = ([action, id, data]: ElementActions) => {
      if (action === 'create') {
        tweens.delete(id);
        elementsRef.current[id] = data;
      }
      if (action === 'delete') {
        tweens.delete(id);
        delete elementsRef.current[id];
      }
      if (action === 'update') {
        const current = elementsRef.current[id];
        if (!current) return;
        tweens.start(id, current, data, performance.now());
        elementsRef.current[id] = {
          ...current,
          ...data,
          customData: { ...current.customData, ...data.customData },
        } as LayeredElement;
      }
      if (action === 'create' || action === 'delete' || (action === 'update' && data.customData)) {
        setTokenChanges({ snapshot: state, elements: Object.values(elementsRef.current) });
      }

      if (frame !== null) cancelAnimationFrame(frame);
      render();
      if (action === 'create') showTokens(api, currentViewer());
    };
    socket.on(WebsocketEvents.ELEMENTS, onElementEvent);

    const onFileEvent = ([action, id, data]: FileActions) => {
      if (action === 'create') {
        filesRef.current[id] = { ...data };
        showFiles(api, Object.values(filesRef.current));
      }
      if (action === 'delete') {
        delete filesRef.current[id];
      }
    };
    socket.on(WebsocketEvents.FILES, onFileEvent);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      socket.off(WebsocketEvents.ELEMENTS, onElementEvent);
      socket.off(WebsocketEvents.FILES, onFileEvent);
      socket.off(WebsocketEvents.SCENE_SETTINGS, onSceneSettings);
    };
  }, [api, socket, state]);

  useEffect(() => {
    if (!api) return;
    showTokens(api, viewer);
    renderStoredElements(api, elementsRef.current, viewer);
  }, [api, viewer]);

  const onlineCount = users?.filter((u) => u.isOnline).length ?? 0;

  const boardSync = useMemo(
    () =>
      createBoardSync({
        sendElement: (action) => socket.emit(WebsocketEvents.ELEMENTS, action),
        // Not volatile: those are dropped while the socket is still writing a drag's changes.
        sendPointer: (pointer) => {
          if (socket.connected) socket.emit(WebsocketEvents.POINTER, pointer);
        },
      }),
    [socket],
  );
  useEffect(
    () => () => {
      boardSync.flush();
      boardSync.dispose();
    },
    [boardSync],
  );

  const onBoardChange = useCallback<NonNullable<ExcalidrawProps['onChange']>>(
    (_elements, appState) => {
      useDrawerStore.getState().setZenMode(appState.zenModeEnabled);
      // Called before onReady too, when the scene's settings are not applied yet.
      if (!api) return;
      if (!canDraw && !MOVE_TOOLS.has(appState.activeTool.type)) {
        api.setActiveTool({ type: 'selection' });
      }
      // A newly shown instance reports its stale grid before the effect applies the scene's settings.
      if (appliedStateRef.current !== state) return;
      const current = sceneSettingsRef.current;
      if (!isAdmin) {
        if (appState.gridStep !== current.gridStep) {
          api.updateScene({ appState: { gridStep: current.gridStep } });
        }
        return;
      }
      if (
        appState.gridModeEnabled === current.gridModeEnabled &&
        appState.gridStep === current.gridStep
      ) {
        return;
      }
      const settings = { gridModeEnabled: appState.gridModeEnabled, gridStep: appState.gridStep };
      sceneSettingsRef.current = settings;
      setSettingsChange({ snapshot: state, settings });
      socket.emit(WebsocketEvents.SCENE_SETTINGS, settings);
    },
    [api, canDraw, isAdmin, socket, state],
  );
  const onPointer = useCallback<NonNullable<ExcalidrawProps['onPointerUpdate']>>(
    (payload) => {
      if (payload.button === 'up' && payload.pointersMap.size > 0) return;
      if (onlineCount <= 1 || !canShowPointer) return;
      const x = Math.round(payload.pointer.x);
      const y = Math.round(payload.pointer.y);
      const laser = payload.pointer.tool === 'laser' && payload.button === 'down';
      boardSync.pointer(laser ? [x, y, 1] : [x, y]);
    },
    [boardSync, onlineCount, canShowPointer],
  );

  const refuseTokenChange = () => {
    showToast({ id: 'token-move-only', intent: 'error', title: t('tokens.control.moveOnly') });
    if (api) renderStoredElements(api, elementsRef.current, viewer);
  };

  const onElementCreated = (id: string, element: OrderedExcalidrawElement) => {
    const token: CustomData['token'] = element.customData?.token;
    if (token && !isAdmin) {
      refuseTokenChange();
      return;
    }
    const customData: CustomData = token
      ? {
          token,
          layerId: element.customData?.layerId ?? activeLayer,
          ownerId: element.customData?.ownerId,
        }
      : { layerId: activeLayer, ownerId: user?.id };
    const payload: LayeredElement = {
      ...element,
      ...(token && { fileId: tokenFileId(id) }),
      customData,
    };
    elementsRef.current[id] = payload;
    if (customData.token)
      setTokenChanges({ snapshot: state, elements: Object.values(elementsRef.current) });
    boardSync.element(['create', id, payload]);
  };
  const onElementUpdated = (id: string, element: Partial<OrderedExcalidrawElement>) => {
    const current = elementsRef.current[id];
    if (!current) return;
    if (current.customData?.token && !isAdmin) {
      const change = playerTokenChange(element);
      if (change.type === 'refused') refuseTokenChange();
      if (change.type !== 'move') return;
      Object.assign(current, change.move);
      boardSync.element(['update', id, change.move]);
      return;
    }

    // The server keeps custom data whole, so it is sent whole.
    const update: Partial<LayeredElement> = {
      ...element,
      ...(element.customData && {
        customData: { ...current.customData, ...element.customData },
      }),
      ...(current.customData?.token && 'fileId' in element && { fileId: tokenFileId(id) }),
    };
    Object.assign(current, update);
    if (update.customData?.token)
      setTokenChanges({ snapshot: state, elements: Object.values(elementsRef.current) });
    boardSync.element(['update', id, update]);
  };
  // Only files of images deleted here are deleted on the server; others just forget them.
  const deletedFileIds = useRef(new Set<string>());
  const onElementDeleted = (id: string) => {
    if (elementsRef.current[id]?.customData?.token && !isAdmin) {
      refuseTokenChange();
      return;
    }
    const fileId = fileIdOf(elementsRef.current[id]);
    if (fileId && !isTokenFileId(fileId)) deletedFileIds.current.add(fileId);
    delete elementsRef.current[id];
    setTokenChanges({ snapshot: state, elements: Object.values(elementsRef.current) });
    boardSync.element(['delete', id]);
  };

  const onFileCreated = (id: string, file: BinaryFiles[string]) => {
    if (filesRef.current[id] || isTokenFileId(id)) return;
    const payload = { ...file, layerId: activeLayer };
    filesRef.current[id] = payload;

    return playerClient
      .rooms({ id: roomId })
      .files.post({ id, file: payload }, { query: { socketId: socket.id } });
  };
  // Not sent: a file's id is a hash of its content, so only metadata such as lastRetrieved changes.
  const onFileUpdated = (id: string, file: BinaryFiles[string]) => {
    if (filesRef.current[id]) Object.assign(filesRef.current[id], file);
  };
  const onFileDeleted = (id: string) => {
    delete filesRef.current[id];
    if (!deletedFileIds.current.delete(id)) return;

    return playerClient
      .rooms({ id: roomId })
      .files({ fileId: id })
      .delete(undefined, { query: { socketId: socket.id } });
  };

  const hasSelectedToken = (instance: ExcalidrawImperativeAPI | undefined) =>
    Object.entries(instance?.getAppState().selectedElementIds ?? {}).some(
      ([elementId, selected]) => selected && elementsRef.current[elementId]?.customData?.token,
    );

  const onRenderTopRightUI = useMemo(() => <RenderTopRightUI roomId={roomId} />, [roomId]);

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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
          ) : !user || !sceneId ? (
            <Spinner
              className={classes.loading}
              label={t('common.loading')}
            />
          ) : (
            mountedSceneIds.map((id) => {
              const isShown = id === sceneId;
              return (
                <div
                  key={id}
                  className={mergeClasses(
                    classes.sceneLayer,
                    !isShown && classes.hiddenScene,
                    !canDraw && classes.moveOnly,
                  )}
                  // The context menu would let players unlock, delete or restyle others' elements.
                  onContextMenuCapture={changesAll ? undefined : stopEvent}
                  onKeyDownCapture={(event) => {
                    if (!canDraw || (!isAdmin && hasSelectedToken(apis[id]?.api))) {
                      stopDrawingKeys(event);
                    }
                  }}
                  onDoubleClickCapture={(event) => {
                    if (!canDraw || (!isAdmin && hasSelectedToken(apis[id]?.api))) stopEvent(event);
                  }}
                  onPointerDownCapture={(event) => {
                    if (event.altKey && !isAdmin && hasSelectedToken(apis[id]?.api))
                      stopEvent(event);
                  }}
                  onDragOverCapture={
                    isShown && isAdmin ? tokenPlacement.onTokenDragOver : undefined
                  }
                  onDropCapture={isShown && isAdmin ? tokenPlacement.onTokenDrop : undefined}
                  onAuxClickCapture={onAuxClickCapture}
                >
                  <ExcalidrawPlus
                    onReady={(instanceApi, focus) =>
                      setApis((prev) => ({ ...prev, [id]: { api: instanceApi, focus } }))
                    }
                    // Changes go to the scene the socket is in: the shown one.
                    onElementCreated={isShown ? onElementCreated : undefined}
                    onElementUpdated={isShown ? onElementUpdated : undefined}
                    onElementDeleted={isShown ? onElementDeleted : undefined}
                    onFileCreated={isShown ? onFileCreated : undefined}
                    onFileUpdated={isShown ? onFileUpdated : undefined}
                    onFileDeleted={isShown ? onFileDeleted : undefined}
                    onPointerUpdate={isShown ? onPointer : undefined}
                    onLinkOpen={onLinkOpen}
                    generateLinkForSelection={(elementId) => elementLink(id, elementId)}
                    detectScroll
                    autoFocus={isShown}
                    langCode={i18n.resolvedLanguage}
                    onPaste={canDraw ? undefined : () => false}
                    // Set, it hides the grid switch.
                    gridModeEnabled={isAdmin ? undefined : sceneSettings.gridModeEnabled}
                    onChange={isShown ? onBoardChange : undefined}
                    UIOptions={{
                      canvasActions: {
                        clearCanvas: isAdmin,
                        loadScene: isAdmin,
                        saveAsImage: isAdmin,
                        export: isAdmin ? undefined : false,
                        changeViewBackgroundColor: isAdmin,
                        saveToActiveFile: isAdmin,
                        toggleTheme: true,
                      },
                      tools: {
                        image: isAdmin,
                      },
                    }}
                    renderTopRightUI={() => onRenderTopRightUI}
                    renderCustomStats={(_elements, appState) => (
                      <RenderCustomStats
                        api={apis[id]?.api ?? null}
                        roomId={roomId}
                        elements={elementsRef.current}
                        appState={appState}
                      />
                    )}
                    // Read once on mount; the snapshot is applied again once the instance is ready.
                    initialData={{
                      elements: isShown
                        ? asRemoteElements(Object.values(state.elements), viewer)
                        : [],
                      files: isShown
                        ? { ...state.files, ...indexTokenFiles(tokenFiles) }
                        : undefined,
                      appState: {
                        name: t('board.sceneName', { roomId }),
                        gridSize: 50,
                        ...(isShown ? sceneSettings : DEFAULT_SCENE_SETTINGS),
                        ...(user.permission === Permission.Gamemaster && {
                          stats: { open: true, panels: STATS_PANELS.generalStats },
                        }),
                      },
                      scrollToContent: true,
                    }}
                  >
                    <MainMenu>
                      <MainMenu.DefaultItems.LoadScene />
                      <MainMenu.DefaultItems.SaveAsImage />
                      <MainMenu.DefaultItems.ClearCanvas />
                      <MainMenu.DefaultItems.Export />
                      <MainMenu.DefaultItems.ToggleTheme />
                    </MainMenu>
                  </ExcalidrawPlus>
                </div>
              );
            })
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
