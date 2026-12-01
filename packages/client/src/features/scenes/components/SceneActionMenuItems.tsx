import { mutationKeys } from '@client/api/mutationKeys';
import { playerClient } from '@client/api/clients/player';
import { roomQueryOptions, useRoom } from '@client/api/room/useRoom';
import { useDialog } from '@client/components/Dialog/DialogProvider';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { queryClient } from '@client/lib/queryClient';
import { useTabsStore } from '@client/stores/tabs';
import { MenuItem } from '@fluentui/react-components';
import { PeopleCommunityAddRegular, TargetRegular } from '@fluentui/react-icons';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SummonDialog } from './SummonDialog';

export function SceneActionMenuItems({
  sceneId,
  sceneName,
}: {
  sceneId: string;
  sceneName: string;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const tabs = useTabsStore();
  const { openScene } = useSceneTabs();
  const { openDialog } = useDialog();

  const activeSceneId = useRoom(roomId).data?.activeSceneId;
  const activateScene = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.activate,
    mutationFn: async () => playerClient.rooms({ id: roomId }).scenes({ sceneId }).activate.post(),
    onSuccess: () => {
      // All at once, so the tab bar shows it in one render: the locked tab only changes its title.
      queryClient.setQueryData(
        roomQueryOptions(roomId).queryKey,
        (current) => current && { ...current, activeSceneId: sceneId },
      );
      if (activeSceneId) tabs.getState().swapScene(activeSceneId, sceneId);
      openScene(sceneId, { preview: false });
    },
  });

  return (
    <>
      <MenuItem
        icon={<TargetRegular />}
        onClick={() => activateScene.mutate()}
      >
        {t('scenes.item.activate')}
      </MenuItem>
      <MenuItem
        icon={<PeopleCommunityAddRegular />}
        onClick={() => void openDialog(SummonDialog, { roomId, sceneId, sceneName })}
      >
        {t('scenes.item.summonPlayers')}
      </MenuItem>
    </>
  );
}
