import { useTokensState, useTokensStore } from '@client/features/tokens/stores/tokens';
import type { TokenLibraryEntry } from '@fumblevtt/shared';
import { makeStyles, MenuDivider, MenuItem } from '@fluentui/react-components';
import {
  AddRegular,
  DeleteRegular,
  EditRegular,
  ErrorCircleRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  PersonAddRegular,
  RenameRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { activeGuideLevel, isInFolder } from '@client/components/Explorer/paths';
import { folderLabel, type TreeItemPosition } from '@client/components/Explorer/tree';
import {
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import { TokenPortrait } from './TokenPortrait';

const useStyles = makeStyles({
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

export type TokenTreeItem = TokenLibraryEntry & TreeItemPosition;

export function TokenItem({
  item,
  onEdit,
  onDelete,
  onCreateToken,
  onPlace,
  onRename,
  onReveal,
}: {
  item: TokenTreeItem;
  onRename: (item: TokenLibraryEntry, name: string) => void;
  onEdit: (item: TokenLibraryEntry) => void;
  onDelete: (item: TokenLibraryEntry) => void;
  onCreateToken: (parentPath: string) => void;
  onPlace: (item: TokenLibraryEntry) => void;
  onReveal?: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const inputClasses = useRenameInputStyles();
  const tokensStore = useTokensStore();
  const open = useTokensState((state) => state.openFolders.includes(item.path));
  const selected = useTokensState((state) => state.selectedPath === item.path);
  const guideLevel = useTokensState((state) =>
    activeGuideLevel(item.path, state.selectedPath, state.openFolders),
  );
  const dropTarget = useTokensState((state) =>
    state.dropFolder ? isInFolder(item.path, state.dropFolder) : false,
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);

  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== item.name) onRename(item, name);
  };

  const handleClick = () => {
    if (onReveal && item.isFolder) {
      onReveal();
      return;
    }
    tokensStore.getState().select(item.path);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'F2') setIsRenaming(true);
    else if (event.key === 'Delete') onDelete(item);
    else if (event.key === 'Enter' && !item.isFolder) onPlace(item);
    else return;
    event.preventDefault();
  };

  const folderIcon = open ? <FolderOpenRegular /> : <FolderRegular />;
  const tokenIcon = item.token ? (
    <TokenPortrait
      token={item.token}
      size={16}
    />
  ) : (
    <ErrorCircleRegular aria-label={t('tokens.errors.image')} />
  );

  return (
    <>
      <TreeRow
        activeGuideLevel={guideLevel}
        ref={treeItemRef}
        value={item.path}
        stickyLabel={item.name}
        parentValue={onReveal ? undefined : (item.parentPath ?? undefined)}
        aria-posinset={item.siblingPos}
        aria-setsize={item.siblingCount}
        data-token-item={item.path}
        level={item.level}
        isFolder={!onReveal && item.isFolder}
        description={onReveal && folderLabel(item.parentPath)}
        open={open}
        icon={item.isFolder ? folderIcon : tokenIcon}
        selected={selected}
        dropTarget={dropTarget}
        rowProps={{ draggable: !isRenaming }}
        onClick={handleClick}
        onDoubleClick={() => {
          if (!item.isFolder) onEdit(item);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          tokensStore.getState().select(item.path);
          setContextMenu({ x: event.clientX, y: event.clientY });
        }}
        onKeyDown={handleKeyDown}
      >
        {isRenaming ? (
          <input
            className={inputClasses.input}
            type="text"
            ref={focusAndSelectNameInput}
            defaultValue={item.name}
            aria-label={t('common.rename')}
            onClick={(event) => event.stopPropagation()}
            onBlur={(event) => commitRename(event.currentTarget.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Escape') event.currentTarget.value = item.name;
              if (event.key === 'Enter' || event.key === 'Escape') treeItemRef.current?.focus();
            }}
          />
        ) : (
          <span className={classes.name}>{item.name}</span>
        )}
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        {item.isFolder ? (
          <>
            <MenuItem
              icon={<PersonAddRegular />}
              onClick={() => onCreateToken(item.path)}
            >
              {t('tokens.new')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => tokensStore.getState().beginCreateFolder(item.path)}
            >
              {t('tokens.newFolder')}
            </MenuItem>
          </>
        ) : (
          <>
            <MenuItem
              icon={<AddRegular />}
              secondaryContent="Enter"
              onClick={() => onPlace(item)}
            >
              {t('tokens.place')}
            </MenuItem>
            <MenuItem
              icon={<EditRegular />}
              onClick={() => onEdit(item)}
            >
              {t('tokens.edit')}
            </MenuItem>
          </>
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
          icon={<RenameRegular />}
          secondaryContent="F2"
          onClick={() => setIsRenaming(true)}
        >
          {t('common.rename')}
        </MenuItem>
        <MenuItem
          icon={<DeleteRegular />}
          secondaryContent="Del"
          onClick={() => onDelete(item)}
        >
          {t('common.delete')}
        </MenuItem>
      </ContextMenu>
    </>
  );
}
