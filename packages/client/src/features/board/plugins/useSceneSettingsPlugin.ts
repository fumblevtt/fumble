import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import type { RoomState } from '@client/api/room/useRoomState';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { DEFAULT_SCENE_SETTINGS, type SceneSettings, WebsocketEvents } from '@fumblevtt/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BoardPlugin } from '../excalidraw/plugin';

export function useSceneSettingsPlugin({
  api,
  state,
  isAdmin,
}: {
  api: ExcalidrawImperativeAPI | null;
  state: RoomState | undefined;
  isAdmin: boolean;
}): { plugin: BoardPlugin; sceneSettings: SceneSettings } {
  const { socket } = useRoomSocket();
  const [changed, setChanged] = useState<{ snapshot: unknown; settings: SceneSettings } | null>(
    null,
  );
  const sceneSettings: SceneSettings =
    changed && changed.snapshot === state
      ? changed.settings
      : { ...DEFAULT_SCENE_SETTINGS, ...state?.settings };
  // What the shown editor should have: set before applying, so applying is not taken for a change.
  const expected = useRef(sceneSettings);

  useEffect(() => {
    if (!api || !state) return;
    expected.current = { ...DEFAULT_SCENE_SETTINGS, ...state.settings };
    api.updateScene({ appState: expected.current, captureUpdate: 'NEVER' });

    const onSettings = (settings: Partial<SceneSettings>) => {
      expected.current = { ...expected.current, ...settings };
      setChanged({ snapshot: state, settings: expected.current });
      api.updateScene({ appState: expected.current, captureUpdate: 'NEVER' });
    };
    socket.on(WebsocketEvents.SCENE_SETTINGS, onSettings);
    return () => {
      socket.off(WebsocketEvents.SCENE_SETTINGS, onSettings);
    };
  }, [api, socket, state]);

  const plugin = useMemo<BoardPlugin>(
    () => ({
      name: 'sceneSettings',
      // Set, it also hides the grid switch.
      props: isAdmin ? {} : { gridModeEnabled: sceneSettings.gridModeEnabled },
      attach: (editor) =>
        editor.onStateChange(['gridModeEnabled', 'gridStep'], ({ gridModeEnabled, gridStep }) => {
          // Hidden editors show other scenes, whose settings are not the socket's to change.
          if (editor !== api) return;
          const wanted = expected.current;
          if (gridModeEnabled === wanted.gridModeEnabled && gridStep === wanted.gridStep) return;
          if (!isAdmin) {
            editor.updateScene({ appState: { gridStep: wanted.gridStep }, captureUpdate: 'NEVER' });
            return;
          }
          expected.current = { gridModeEnabled, gridStep };
          setChanged({ snapshot: state, settings: expected.current });
          socket.emit(WebsocketEvents.SCENE_SETTINGS, expected.current);
        }),
    }),
    [api, isAdmin, sceneSettings.gridModeEnabled, socket, state],
  );

  return { plugin, sceneSettings };
}
