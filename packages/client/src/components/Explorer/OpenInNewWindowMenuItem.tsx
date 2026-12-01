import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuItem } from '@fluentui/react-components';
import { WindowNewRegular } from '@fluentui/react-icons';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

export function OpenInNewWindowMenuItem({
  kind,
  id,
}: {
  kind: 'scene' | 'character' | 'note';
  id: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const roomId = useRoomId();
  const open = () => {
    const { href } = router.buildLocation(
      kind === 'scene'
        ? { to: '/room/$id/popout/scene/$sceneId', params: { id: roomId, sceneId: id } }
        : kind === 'note'
          ? { to: '/room/$id/popout/note/$noteId', params: { id: roomId, noteId: id } }
          : {
              to: '/room/$id/popout/character/$characterId',
              params: { id: roomId, characterId: id },
            },
    );
    window.open(href, '_blank', 'noopener');
  };
  return (
    <MenuItem
      icon={<WindowNewRegular />}
      onClick={open}
    >
      {t('explorer.openInNewWindow')}
    </MenuItem>
  );
}
