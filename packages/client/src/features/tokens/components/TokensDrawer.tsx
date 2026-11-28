import { useTokenMutations, useTokens } from '@client/api/tokens';
import { queryKeys } from '@client/api/queryKeys';
import {
  Explorer,
  ExplorerMessage,
  ExplorerTree,
  revealTreeRow,
} from '@client/components/Explorer/Explorer';
import {
  canMoveInto,
  getTargetFolder,
  getVisibleTreeItems,
  isSearching,
  searchTreeItems,
  toggleItem,
} from '@client/components/Explorer/tree';
import { useExplorerDrag } from '@client/components/Explorer/useExplorerDrag';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useTokensState, useTokensStore } from '@client/features/tokens/stores/tokens';
import type { TokenLibraryEntry, TokenTemplate } from '@fumblevtt/shared';
import { MenuItem } from '@fluentui/react-components';
import {
  ArrowClockwiseRegular,
  FolderAddRegular,
  PersonAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { Fragment, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayerTokensSection } from './PlayerTokensSection';
import { TokenDeleteDialog } from './TokenDeleteDialog';
import { type TokenEditorDraft, TokenEditor } from './TokenEditor';
import { TokenFolderCreate } from './TokenFolderCreate';
import { TOKEN_DRAG_TYPE } from '../utils/tokenImage';
import { TokenItem } from './TokenItem';
import { type TokenPlayer, usePlayerTokens } from '../hooks/usePlayerTokens';

const TOKEN_ITEM_ATTRIBUTE = 'data-token-item';

export function TokensDrawer({
  onPlaceToken,
  onPlacePlayerToken,
}: {
  onPlaceToken: (entry: TokenLibraryEntry) => void;
  onPlacePlayerToken: (player: TokenPlayer) => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const tokensStore = useTokensStore();
  const { data, isSuccess, isError } = useTokens(roomId);
  const { create, save, rename, move, remove } = useTokenMutations(roomId);
  const playerTokens = usePlayerTokens(roomId);
  const playerIds = new Set(playerTokens.players.map((player) => player.id));
  const entries = (data ?? []).filter(
    (entry) => !entry.token?.playerId || !playerIds.has(entry.token.playerId),
  );
  const entriesByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const storedOpenFolders = useTokensState((state) => state.openFolders);
  const openFolders = isSuccess
    ? storedOpenFolders.filter((path) => entriesByPath.has(path))
    : storedOpenFolders;
  const pendingFolder = useTokensState((state) => state.pendingFolder);
  const isRootDropTarget = useTokensState((state) => state.dropFolder === null);
  const search = useTokensState((state) => state.search);
  const searching = isSearching(search);
  const results = searchTreeItems(entries, search);
  const treeRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<TokenEditorDraft | null>(null);
  const [deleting, setDeleting] = useState<TokenLibraryEntry | null>(null);

  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('tokens.errors.save'), text: error.message });

  const selectedFolder = () => {
    const { selectedPath } = tokensStore.getState();
    return getTargetFolder(selectedPath ? entriesByPath.get(selectedPath) : undefined);
  };

  const reveal = (entry: TokenLibraryEntry) => {
    const state = tokensStore.getState();
    const folder = entry.isFolder ? entry.path : entry.parentPath;
    if (folder) state.openFolder(folder);
    state.select(entry.path);
    state.setSearch('');
    revealTreeRow(treeRef.current, TOKEN_ITEM_ATTRIBUTE, entry.path);
  };

  const editPlayerToken = (player: TokenPlayer) => {
    playerTokens
      .ensure(player)
      .then((entry) => setDraft({ entry, parentPath: entry.parentPath }), showError);
  };

  const renameEntry = (entry: TokenLibraryEntry, name: string) =>
    rename.mutate(
      { path: entry.path, name },
      {
        onSuccess: (renamed) => tokensStore.getState().followPath(entry.path, renamed.path),
        onError: showError,
      },
    );

  const saveDraft = (token: TokenTemplate) => {
    if (!draft) return;
    const options = {
      onSuccess: (entry: TokenLibraryEntry) => {
        const state = tokensStore.getState();
        if (draft.entry) state.followPath(draft.entry.path, entry.path);
        if (draft.parentPath) state.openFolder(draft.parentPath);
        state.select(entry.path);
        setDraft(null);
      },
      onError: showError,
    };
    if (draft.entry?.id) {
      save.mutate({ id: draft.entry.id, token }, options);
      return;
    }
    create.mutate(
      { name: token.name, parentPath: draft.parentPath, isFolder: false, token },
      options,
    );
  };

  const deleteEntry = (entry: TokenLibraryEntry) =>
    remove.mutate(entry.path, {
      onSuccess: () => {
        tokensStore.getState().select(null);
        setDeleting(null);
      },
      onError: showError,
    });

  const drag = useExplorerDrag({
    dataType: 'application/x-fumblevtt-token-item',
    attribute: TOKEN_ITEM_ATTRIBUTE,
    items: entriesByPath,
    enabled: !searching,
    getKey: (item) => item.path,
    getFolder: getTargetFolder,
    canMove: canMoveInto,
    getState: tokensStore.getState,
    onMove: (dragged, dropFolder) =>
      move.mutate(
        { path: dragged.path, parentPath: dropFolder },
        {
          onSuccess: (moved) => {
            const state = tokensStore.getState();
            state.followPath(dragged.path, moved.path);
            if (dropFolder) state.openFolder(dropFolder);
            state.select(moved.path);
          },
          onError: showError,
        },
      ),
  });

  const onDragStart = (event: React.DragEvent<HTMLElement>) => {
    drag.onDragStart(event);
    const path =
      event.target instanceof Element
        ? event.target.closest(`[${TOKEN_ITEM_ATTRIBUTE}]`)?.getAttribute(TOKEN_ITEM_ATTRIBUTE)
        : null;
    const entry = path ? entriesByPath.get(path) : undefined;
    if (!entry?.id || entry.isFolder) return;
    event.dataTransfer.setData(TOKEN_DRAG_TYPE, entry.id);
    event.dataTransfer.effectAllowed = searching ? 'copy' : 'copyMove';
  };

  const itemActions = {
    onEdit: (entry: TokenLibraryEntry) => setDraft({ entry, parentPath: entry.parentPath }),
    onDelete: setDeleting,
    onRename: renameEntry,
    onCreateToken: (parentPath: string) => setDraft({ parentPath }),
    onPlace: onPlaceToken,
  };

  return (
    <Explorer
      {...drag}
      onDragStart={onDragStart}
      title={t('tokens.title')}
      search={search}
      onSearchChange={tokensStore.getState().setSearch}
      footer={
        <PlayerTokensSection
          key="players"
          playerTokens={playerTokens}
          onPlace={onPlacePlayerToken}
          onEdit={editPlayerToken}
        />
      }
      actions={
        <>
          <IconAction
            label={t('tokens.new')}
            icon={<PersonAddRegular />}
            onClick={() => setDraft({ parentPath: selectedFolder() })}
          />
          <IconAction
            label={t('tokens.newFolder')}
            icon={<FolderAddRegular />}
            onClick={() => tokensStore.getState().beginCreateFolder(selectedFolder())}
          />
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).tokens });
              void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).users });
            }}
          />
          <IconAction
            label={t('tokens.collapse')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => tokensStore.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      {isError && <ExplorerMessage>{t('tokens.errors.load')}</ExplorerMessage>}
      {isSuccess && !entries.length && !pendingFolder && (
        <ExplorerMessage>{t('tokens.empty')}</ExplorerMessage>
      )}
      <ExplorerTree
        ref={treeRef}
        label={t('tokens.title')}
        openItems={openFolders}
        onOpenItemChange={(path, open) =>
          tokensStore.getState().setOpenFolders((folders) => toggleItem(folders, path, open))
        }
        dropTarget={isRootDropTarget}
        noMatches={searching && !results.length}
        onDeselect={() => tokensStore.getState().select(null)}
        rootMenu={
          <>
            <MenuItem
              icon={<PersonAddRegular />}
              onClick={() => setDraft({ parentPath: null })}
            >
              {t('tokens.new')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => tokensStore.getState().beginCreateFolder(null)}
            >
              {t('tokens.newFolder')}
            </MenuItem>
          </>
        }
      >
        {searching ? (
          results.map((item) => (
            <TokenItem
              key={item.path}
              item={item}
              {...itemActions}
              onReveal={() => reveal(item)}
            />
          ))
        ) : (
          <>
            {pendingFolder?.parentPath === null && <TokenFolderCreate parentPath={null} />}
            {getVisibleTreeItems(entries, new Set(openFolders)).map((item) => (
              <Fragment key={item.path}>
                <TokenItem
                  item={item}
                  {...itemActions}
                />
                {pendingFolder?.parentPath === item.path && (
                  <TokenFolderCreate parentPath={item.path} />
                )}
              </Fragment>
            ))}
          </>
        )}
      </ExplorerTree>

      {draft && (
        <TokenEditor
          key={draft.entry?.path ?? `new:${draft.parentPath}`}
          draft={draft}
          pending={create.isPending || save.isPending}
          onSave={saveDraft}
          onClose={() => setDraft(null)}
        />
      )}
      <TokenDeleteDialog
        entry={deleting}
        pending={remove.isPending}
        onDelete={deleteEntry}
        onClose={() => setDeleting(null)}
      />
    </Explorer>
  );
}
