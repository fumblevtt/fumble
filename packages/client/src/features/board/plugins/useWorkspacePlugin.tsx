import { useCan } from '@client/api/permissions';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useDrawerStore } from '@client/stores/drawer';
import { useThemeStore } from '@client/stores/theme';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { RolePermission } from '@fumblevtt/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { RenderCustomStats } from '../components/RenderCustomStats';
import { RenderTopRightUI } from '../components/RenderTopRightUI';
import type { BoardPlugin } from '../excalidraw/plugin';
import type { BoardSync } from '../hooks/useBoardSync';
import type { SceneStore } from '../hooks/useSceneStore';

export function useWorkspacePlugin({
  api,
  stored,
  boardSync,
}: {
  api: ExcalidrawImperativeAPI | null;
  stored: SceneStore['get'];
  boardSync: BoardSync;
}): BoardPlugin {
  const roomId = useRoomId();
  const { i18n } = useTranslation();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const canShowPointer = useCan(roomId)(RolePermission.ShowPointer);
  const { data: users } = useRoomUsers(roomId);
  const othersOnline = (users?.filter((user) => user.isOnline).length ?? 0) > 1;
  const topRightUI = useMemo(() => <RenderTopRightUI roomId={roomId} />, [roomId]);

  return useMemo<BoardPlugin>(
    () => ({
      name: 'workspace',
      props: {
        // Controlled, so every mounted scene shares it.
        theme,
        onThemeChange: (next) => setTheme(next === 'dark' ? 'dark' : 'light'),
        langCode: i18n.resolvedLanguage,
        detectScroll: true,
        // Editors mount when shown.
        autoFocus: true,
        renderTopRightUI: () => topRightUI,
        renderCustomStats: (_elements, appState) => (
          <RenderCustomStats
            api={api}
            roomId={roomId}
            stored={stored}
            appState={appState}
          />
        ),
        onPointerUpdate: (payload) => {
          if (payload.button === 'up' && payload.pointersMap.size > 0) return;
          if (!othersOnline || !canShowPointer) return;
          const x = Math.round(payload.pointer.x);
          const y = Math.round(payload.pointer.y);
          const laser = payload.pointer.tool === 'laser' && payload.button === 'down';
          boardSync.pointer(laser ? [x, y, 1] : [x, y]);
        },
      },
      attach: (editor) =>
        editor.onStateChange('zenModeEnabled', (enabled) =>
          useDrawerStore.getState().setZenMode(enabled),
        ),
    }),
    [
      api,
      boardSync,
      canShowPointer,
      stored,
      i18n.resolvedLanguage,
      othersOnline,
      roomId,
      setTheme,
      theme,
      topRightUI,
    ],
  );
}
