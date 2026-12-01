import { mutationKeys } from '@client/api/mutationKeys';
import { userAvatarProps } from '@client/utils/userAppearance';
import { fullName } from '@fumblevtt/shared';
import { playerClient } from '@client/api/clients/player';
import { useIsRoomAdmin } from '@client/api/permissions';
import { roomQueryOptions, useRoom } from '@client/api/room/useRoom';
import { useRoomUsers } from '@client/api/room/useRoomUsers';
import { queryKeys } from '@client/api/queryKeys';
import { useSceneItems } from '@client/features/scenes/api/scenes';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useDialog } from '@client/components/Dialog/DialogProvider';
import { useTabsStore } from '@client/stores/tabs';
import {
  canPasteInto,
  getActiveGuideFolder,
  getClipboardItem,
  useSceneTree,
  useSceneTreeStore,
} from '@client/features/scenes/stores/sceneTree';
import {
  AvatarGroup,
  AvatarGroupItem,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  MenuDivider,
  MenuItem,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  ClipboardPasteRegular,
  CopyRegular,
  CutRegular,
  DeleteRegular,
  EditRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  ImageAddRegular,
  ImageRegular,
  PeopleCommunityAddRegular,
  WindowNewRegular,
  TargetRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { isInFolder } from '@client/components/Explorer/paths';
import { type FlatSceneTreeItem, getTargetFolder } from '../utils/scenesTree';
import {
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import { folderLabel } from '@client/components/Explorer/tree';
import { SummonDialog } from './SummonDialog';
import { useSceneTreeMutations } from '../hooks/useSceneTreeMutations';
import { useSceneTabs } from '@client/hooks/useSceneTabs';
import { useUserSettings } from '@client/features/user-settings/components/UserSettings';

const useStyles = makeStyles({
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  active: {
    fontWeight: tokens.fontWeightBold,
  },
  offline: {
    opacity: 0.45,
  },
  elsewhere: {
    opacity: 0.7,
    filter: 'grayscale(1)',
  },
  editable: {
    cursor: 'pointer',
  },
});

const clipboardKeys: Partial<Record<string, 'cut' | 'copy' | 'paste'>> = {
  x: 'cut',
  c: 'copy',
  v: 'paste',
};

export interface SceneItemProps {
  item: FlatSceneTreeItem;
  current: boolean;
  isActiveScene: boolean;
  onReveal?: () => void;
}

export function SceneItem(props: SceneItemProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const inputClasses = useRenameInputStyles();
  const { item, current, isActiveScene, onReveal } = props;
  const roomId = useRoomId();
  const canEdit = useIsRoomAdmin(roomId);
  const sceneTree = useSceneTreeStore();
  const tabs = useTabsStore();
  const { openScene, showScene, openSceneWindow } = useSceneTabs();
  const { openDialog } = useDialog();

  const items = useSceneItems(roomId);

  const open = useSceneTree((state) => state.openFolders.includes(item.id));
  const selected = useSceneTree((state) => state.selectedId === item.id);
  const dropTarget = useSceneTree((state) =>
    state.dropFolder ? isInFolder(item.path, state.dropFolder) : false,
  );
  const cut = useSceneTree((state) => {
    const clipboardItem = getClipboardItem(state, items);
    return state.clipboard?.action === 'cut' && clipboardItem
      ? isInFolder(item.path, clipboardItem.path)
      : false;
  });
  const canPaste = useSceneTree((state) => canPasteInto(state, items, getTargetFolder(item)));
  const activeGuideLevel = useSceneTree((state) => {
    const folder = getActiveGuideFolder(state, items);
    return folder && item.path !== folder.path && isInFolder(item.path, folder.path)
      ? folder.level
      : undefined;
  });
  const { paste } = useSceneTreeMutations();

  const handleClipboard = (action: 'cut' | 'copy' | 'paste') => {
    if (action === 'paste') paste(getTargetFolder(item));
    else sceneTree.getState().setClipboard({ action, itemId: item.id });
  };

  const [isRenaming, setIsRenaming] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);

  const { data: users } = useRoomUsers(roomId);
  const userSettings = useUserSettings();

  const room = playerClient.rooms({ id: roomId });
  const refreshScenes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).scenes });
  const showError = (title: string) => (error: Error) =>
    showToast({ intent: 'error', title, text: error.message });

  const renameItem = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.rename,
    mutationFn: async (name: string) => {
      const response = await room.scenes.rename.post({ path: item.path, name });
      if (response.error) throw response.error;
    },
    onSuccess: (_, name) => {
      if (item.isFolder)
        sceneTree.getState().followFolder(item.path, `${item.parentId ?? ''}/${name}`);
    },
    onError: showError(
      item.isFolder ? t('scenes.errors.rename.folder') : t('scenes.errors.rename.scene'),
    ),
    onSettled: refreshScenes,
  });

  const deleteItem = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.remove,
    mutationFn: async () => {
      const response = await room.scenes.delete({ path: item.path });
      if (response.error) throw response.error;
    },
    onSuccess: () => {
      setDeleteDialogOpen(false);
      const deleted = new Set(
        [...items.values()]
          .filter((scene) => !scene.isFolder && isInFolder(scene.path, item.path))
          .map((scene) => scene.id),
      );
      const next = tabs.getState().close((tab) => tab.kind === 'scene' && deleted.has(tab.id));
      if (next?.kind === 'scene') showScene(next.id);
    },
    onError: showError(
      item.isFolder ? t('scenes.errors.delete.folder') : t('scenes.errors.delete.scene'),
    ),
    onSettled: refreshScenes,
  });

  const activeSceneId = useRoom(roomId).data?.activeSceneId;
  const activateScene = useMutation({
    mutationKey: mutationKeys.room(roomId).scenes.activate,
    mutationFn: async () => room.scenes({ sceneId: item.id }).activate.post(),
    onSuccess: () => {
      // All at once, so the tab bar shows it in one render: the locked tab only changes its title.
      queryClient.setQueryData(
        roomQueryOptions(roomId).queryKey,
        (current) => current && { ...current, activeSceneId: item.id },
      );
      if (activeSceneId) tabs.getState().swapScene(activeSceneId, item.id);
      openScene(item.id, { preview: false });
    },
  });

  // Enter and Escape both end up here via blur.
  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== item.name) renameItem.mutate(name);
  };

  const handleClick = () => {
    if (onReveal && item.isFolder) {
      onReveal();
      return;
    }
    sceneTree.getState().select(item.id);
    if (!item.isFolder) openScene(item.id, { preview: true });
  };

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    sceneTree.getState().select(item.id);
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // Keys typed into the rename input or a menu item opened from this row bubble up to here.
    if (event.target !== event.currentTarget || !canEdit) return;
    const clipboardAction =
      (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
        ? clipboardKeys[event.key.toLowerCase()]
        : undefined;
    if (event.key === 'F2') {
      setIsRenaming(true);
    } else if (event.key === 'Delete') {
      setDeleteDialogOpen(true);
    } else if (clipboardAction && (clipboardAction !== 'paste' || canPaste)) {
      handleClipboard(clipboardAction);
    } else if (event.key === 'Escape' && sceneTree.getState().clipboard?.action === 'cut') {
      sceneTree.getState().setClipboard(null);
    } else {
      return;
    }
    event.preventDefault();
  };

  const FolderIcon = open ? FolderOpenRegular : FolderRegular;
  const playersHere =
    users
      ?.filter((user) =>
        user.isOnline ? user.sceneIds.includes(item.id) : user.sceneId === item.id,
      )
      .toSorted((a, b) => Number(b.isOnline) - Number(a.isOnline)) ?? [];

  return (
    <>
      <TreeRow
        ref={treeItemRef}
        value={item.id}
        stickyLabel={item.name}
        parentValue={onReveal ? undefined : (item.parentId ?? undefined)}
        aria-posinset={item.siblingPos}
        aria-setsize={item.siblingCount}
        data-scene-item={item.id}
        level={item.level}
        isFolder={!onReveal && item.isFolder}
        description={onReveal && folderLabel(item.parentId)}
        open={open}
        current={current}
        cut={cut}
        icon={item.isFolder ? <FolderIcon /> : <ImageRegular />}
        selected={selected}
        dropTarget={dropTarget}
        activeGuideLevel={activeGuideLevel}
        rowProps={{ draggable: canEdit && !isRenaming && !onReveal }}
        onClick={handleClick}
        // The drawer handles the drag events.
        onDoubleClick={() => {
          if (!item.isFolder) openScene(item.id, { preview: false });
        }}
        onContextMenu={handleContextMenu}
        onKeyDown={handleKeyDown}
      >
        {isRenaming ? (
          <input
            className={inputClasses.input}
            type="text"
            ref={focusAndSelectNameInput}
            defaultValue={item.name}
            aria-label={
              item.isFolder
                ? t('scenes.item.renameLabel.folder', { name: item.name })
                : t('scenes.item.renameLabel.scene', { name: item.name })
            }
            onClick={(event) => event.stopPropagation()}
            onBlur={(event) => commitRename(event.currentTarget.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') event.currentTarget.value = item.name;
              // Blurring the input commits the rename.
              if (event.key === 'Enter' || event.key === 'Escape') treeItemRef.current?.focus();
            }}
          />
        ) : (
          <>
            <span className={mergeClasses(classes.name, isActiveScene && classes.active)}>
              {item.name}
            </span>
            {playersHere.length > 0 ? (
              <AvatarGroup
                layout="stack"
                size={16}
              >
                {playersHere.map((user) => (
                  <Tooltip
                    key={user.id}
                    withArrow
                    content={
                      !user.isOnline
                        ? t('common.offlineUser', { name: fullName(user) })
                        : user.focusedSceneId === item.id
                          ? fullName(user)
                          : t('common.backgroundUser', { name: fullName(user) })
                    }
                    relationship="label"
                  >
                    <AvatarGroupItem
                      {...userAvatarProps(user)}
                      className={mergeClasses(
                        !user.isOnline && classes.offline,
                        user.isOnline && user.focusedSceneId !== item.id && classes.elsewhere,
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
            ) : null}
          </>
        )}
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        {item.isFolder ? (
          <>
            <MenuItem
              icon={<ImageAddRegular />}
              onClick={() => sceneTree.getState().beginCreate('scene', item.id)}
            >
              {t('scenes.actions.newScene')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => sceneTree.getState().beginCreate('folder', item.id)}
            >
              {t('scenes.actions.newFolder')}
            </MenuItem>
          </>
        ) : (
          <>
            <MenuItem
              icon={<TargetRegular />}
              onClick={() => activateScene.mutate()}
            >
              {t('scenes.item.activate')}
            </MenuItem>
            <MenuItem
              icon={<PeopleCommunityAddRegular />}
              onClick={() =>
                void openDialog(SummonDialog, {
                  roomId,
                  sceneId: item.id,
                  sceneName: item.name,
                })
              }
            >
              {t('scenes.item.summonPlayers')}
            </MenuItem>
            <MenuItem
              icon={<WindowNewRegular />}
              onClick={() => openSceneWindow(item.id)}
            >
              {t('scenes.item.openInNewWindow')}
            </MenuItem>
          </>
        )}
        {!item.isFolder && item.id && (
          <CopyLinkMenuItem
            kind="scene"
            id={item.id}
          />
        )}
        {onReveal && (
          <MenuItem
            icon={<TextBulletListTreeRegular />}
            onClick={onReveal}
          >
            {t('explorer.reveal')}
          </MenuItem>
        )}
        <MenuDivider />
        <MenuItem
          icon={<CutRegular />}
          secondaryContent="Ctrl+X"
          onClick={() => handleClipboard('cut')}
        >
          {t('common.cut')}
        </MenuItem>
        <MenuItem
          icon={<CopyRegular />}
          secondaryContent="Ctrl+C"
          onClick={() => handleClipboard('copy')}
        >
          {t('common.copy')}
        </MenuItem>
        {canPaste ? (
          <MenuItem
            icon={<ClipboardPasteRegular />}
            secondaryContent="Ctrl+V"
            onClick={() => handleClipboard('paste')}
          >
            {t('common.paste')}
          </MenuItem>
        ) : null}
        <MenuDivider />
        <MenuItem
          icon={<EditRegular />}
          secondaryContent="F2"
          onClick={() => setIsRenaming(true)}
        >
          {t('common.rename')}
        </MenuItem>
        <MenuItem
          icon={<DeleteRegular />}
          secondaryContent="Del"
          onClick={() => setDeleteDialogOpen(true)}
        >
          {t('common.delete')}
        </MenuItem>
      </ContextMenu>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(_, data) => setDeleteDialogOpen(data.open)}
      >
        <DialogSurface>
          <DialogTitle>
            {item.isFolder
              ? t('scenes.item.deleteDialog.title.folder')
              : t('scenes.item.deleteDialog.title.scene')}
          </DialogTitle>
          <DialogBody>
            <DialogContent>
              {item.isFolder
                ? t('scenes.item.deleteDialog.body.folder', { name: item.name })
                : t('scenes.item.deleteDialog.body.scene', { name: item.name })}
            </DialogContent>
            <DialogActions>
              <Button
                appearance="primary"
                disabled={deleteItem.isPending}
                onClick={() => deleteItem.mutate()}
              >
                {t('common.delete')}
              </Button>
              <Button
                appearance="secondary"
                onClick={() => setDeleteDialogOpen(false)}
              >
                {t('common.cancel')}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
