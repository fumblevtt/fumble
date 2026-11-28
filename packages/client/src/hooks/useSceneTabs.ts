import { mutationKeys } from '@client/api/mutationKeys';
import { playerClient } from '@client/api/clients/player';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { getActiveTab, useTabsStore } from '@client/stores/tabs';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

/** Tabs of gamemasters and assistants show the scene in their address; other tabs follow the server, so showing a scene moves the user. */
export function useSceneTabs() {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { sceneId: shownSceneId, choosesScene } = useRoomSocket();
  const routerNavigate = useNavigate();
  const router = useRouter();

  const navigate = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.navigate,
    // The server then moves this player's tabs, which reloads the snapshot.
    mutationFn: async (sceneId: string) => {
      const response = await playerClient.rooms({ id: roomId }).scenes({ sceneId }).navigate.post();
      if (response.error) throw response.error;
    },
    onError: (error) =>
      showToast({ intent: 'error', title: t('tabs.openSceneFailed'), text: error.message }),
  });

  const showScene = (sceneId: string) => {
    if (shownSceneId === sceneId) return;
    if (!choosesScene) {
      navigate.mutate(sceneId);
      return;
    }
    void routerNavigate({ to: '/room/$id/scene/$sceneId', params: { id: roomId, sceneId } });
  };

  const openSceneWindow = (sceneId: string) => {
    const { href } = router.buildLocation({
      to: '/room/$id/scene/$sceneId',
      params: { id: roomId, sceneId },
    });
    window.open(href, '_blank', 'noopener');
  };

  const openScene = (sceneId: string, options?: { preview?: boolean }) => {
    tabs.getState().open('scene', sceneId, options);
    showScene(sceneId);
  };

  return { openScene, showScene, openSceneWindow };
}

export function useSceneTabSync(
  sceneId: string | undefined,
  { onlyScene = false }: { onlyScene?: boolean } = {},
) {
  const tabs = useTabsStore();
  const previous = useRef<string>(undefined);

  useEffect(() => {
    if (!sceneId || sceneId === previous.current) return;
    previous.current = sceneId;
    if (onlyScene) {
      tabs.getState().replaceScene(sceneId);
      return;
    }
    const active = getActiveTab(tabs.getState());
    tabs.getState().open('scene', sceneId, { activate: !active || active.kind === 'scene' });
  }, [sceneId, tabs, onlyScene]);
}
