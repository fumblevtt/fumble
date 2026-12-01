import { playerClient } from '@client/api/clients/player';
import { mutationKeys } from '@client/api/mutationKeys';
import { useIsRoomAdmin } from '@client/api/permissions';
import { queryKeys } from '@client/api/queryKeys';
import { responseData } from '@client/api/response';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import {
  type ExplorerAdapter,
  useExplorerActions,
} from '@client/components/Explorer/core/useExplorerActions';
import { isInFolder } from '@client/components/Explorer/paths';
import { useRoomId } from '@client/components/Room/RoomContext';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { queryClient } from '@client/lib/queryClient';
import { useTabsStore } from '@client/stores/tabs';
import { TAB_ID } from '@client/utils/tabId';
import { userAvatarProps } from '@client/utils/userAppearance';
import {
  AvatarGroup,
  AvatarGroupItem,
  makeStyles,
  mergeClasses,
  Tooltip,
} from '@fluentui/react-components';
import {
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  ImageAddRegular,
  ImageRegular,
} from '@fluentui/react-icons';
import { fullName } from '@fumblevtt/shared';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { type SceneEntry, useScenes } from '../api/scenes';
import { SceneActionMenuItems, useSummonDialog } from '../components/SceneActionMenuItems';
import { useSceneTreeStore } from '../stores/sceneTree';

const NO_SCENES: SceneEntry[] = [];

const useStyles = makeStyles({
  offline: { opacity: 0.45 },
  editable: { cursor: 'pointer' },
});

function PlayersHere({ item }: { item: SceneEntry }) {
  const { t } = useTranslation();
  const classes = useStyles();
  const roomId = useRoomId();
  const { data: users } = useRoomUsers(roomId);
  const userSettings = useUserSettings();
  const playersHere =
    users
      ?.filter((user) => (user.isOnline ? user.currentSceneId : user.sceneId) === item.id)
      .toSorted((a, b) => Number(b.isOnline) - Number(a.isOnline)) ?? [];
  if (item.isFolder || !playersHere.length) return null;
  return (
    <AvatarGroup
      layout="stack"
      size={16}
    >
      {playersHere.map((user) => (
        <Tooltip
          key={user.id}
          withArrow
          content={
            user.isOnline ? fullName(user) : t('common.offlineUser', { name: fullName(user) })
          }
          relationship="label"
        >
          <AvatarGroupItem
            {...userAvatarProps(user)}
            className={mergeClasses(
              !user.isOnline && classes.offline,
              userSettings.canEdit(user) && classes.editable,
            )}
            onClick={(event) => {
              if (!userSettings.canEdit(user)) return;
              event.stopPropagation();
              userSettings.open(user.id);
            }}
          />
        </Tooltip>
      ))}
    </AvatarGroup>
  );
}

export function useScenesExplorer({
  sceneId,
  activeSceneId,
}: {
  sceneId?: string;
  activeSceneId?: string;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useSceneTreeStore();
  const summon = useSummonDialog();
  const tabs = useTabsStore();
  const canEdit = useIsRoomAdmin(roomId);
  const { openScene, showScene } = useSceneTabs();
  const { data: scenes = NO_SCENES } = useScenes(roomId);
  const room = () => playerClient.rooms({ id: roomId });
  const keys = mutationKeys.room(roomId).scenes;
  const onSettled = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes });
  const activePath = scenes.find((scene) => scene.id === activeSceneId)?.path;

  const create = useMutation({
    mutationKey: keys.create,
    mutationFn: async (body: { name: string; parentPath: string | null; isFolder: boolean }) =>
      responseData(await room().scenes.post(body)),
    onSettled,
  });
  const rename = useMutation({
    mutationKey: keys.rename,
    mutationFn: async (body: { path: string; name: string }) =>
      responseData(await room().scenes.rename.post(body)),
    onSettled,
  });
  const move = useMutation({
    mutationKey: keys.move,
    mutationFn: async (body: { path: string; parentPath: string }) =>
      responseData(await room().scenes.move.post(body)),
    onSettled,
  });
  const copy = useMutation({
    mutationKey: keys.copy,
    mutationFn: async (body: { path: string; parentPath: string }) =>
      responseData(await room().scenes.copy.post(body)),
    onSettled,
  });
  const remove = useMutation({
    mutationKey: keys.remove,
    mutationFn: async (path: string) => {
      const { trashId } = responseData(await room().scenes.delete({ path, tabId: TAB_ID }));
      if (!trashId) throw new Error('Not moved to the trash');
      return trashId;
    },
    onSettled,
  });
  const restore = useMutation({
    mutationKey: keys.restore,
    mutationFn: async (trashId: string) =>
      responseData(await room().scenes.restore.post({ trashId })),
    onSettled,
  });

  const closeTabsWithin = (item: SceneEntry) => {
    const current = queryClient.getQueryData<SceneEntry[]>(queryKeys.room(roomId).scenes);
    const ids = new Set([
      item.id,
      ...(current ?? [])
        .filter((scene) => isInFolder(scene.path, item.path))
        .map((scene) => scene.id),
    ]);
    const next = tabs.getState().close((tab) => tab.kind === 'scene' && ids.has(tab.id));
    if (next?.kind === 'scene') showScene(next.id);
  };

  const adapter: ExplorerAdapter<SceneEntry> = {
    id: 'scene',
    store,
    items: scenes.map((item) => ({ tree: '', item })),
    readOnly: !canEdit,
    files: {
      rename: (_, item, name) => rename.mutateAsync({ path: item.path, name }),
      move: ({ item }, _, parentPath) =>
        move.mutateAsync({ path: item.path, parentPath: parentPath ?? '/' }),
      copy: ({ item }, _, parentPath) =>
        copy.mutateAsync({ path: item.path, parentPath: parentPath ?? '/' }),
      trash: async (_, item) => {
        const trashId = await remove.mutateAsync(item.path);
        closeTabsWithin(item);
        return trashId;
      },
      restore: (_, trashId) => restore.mutateAsync(trashId),
    },
    create: (_, { name, parentPath, kind }) =>
      create.mutateAsync({ name, parentPath, isFolder: kind === 'folder' }),
    createKinds: [
      {
        kind: 'scene',
        isFolder: false,
        label: t('scenes.actions.newScene'),
        inputLabel: t('scenes.create.nameLabel.scene'),
        icon: <ImageAddRegular />,
      },
      {
        kind: 'folder',
        isFolder: true,
        label: t('scenes.actions.newFolder'),
        inputLabel: t('scenes.create.nameLabel.folder'),
        icon: <FolderAddRegular />,
      },
    ],
    clipboard: ['cut', 'copy'],
    crossTree: false,
    linkKind: 'scene',
    currentId: sceneId,
    icon: (item, open) =>
      item.isFolder ? open ? <FolderOpenRegular /> : <FolderRegular /> : <ImageRegular />,
    open: ({ item }, { preview }) => {
      if (item.id) openScene(item.id, { preview });
    },
    menuItems: (items) => {
      const [first] = items;
      const sceneId = first?.item.id;
      return items.length === 1 && first && sceneId ? (
        <SceneActionMenuItems
          sceneId={sceneId}
          onSummon={() => summon(sceneId, first.item.name)}
        />
      ) : null;
    },
    emphasize: (item) =>
      item.isFolder
        ? activePath !== undefined && isInFolder(activePath, item.path)
        : item.id === activeSceneId,
    RowExtras: PlayersHere,
  };

  return { adapter, actions: useExplorerActions(adapter) };
}
