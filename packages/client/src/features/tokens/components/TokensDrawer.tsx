import { useTokenMutations, useTokens } from '@client/api/tokens';
import { queryKeys } from '@client/api/queryKeys';
import {
  ExplorerDropOverlay,
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import { Explorer, ExplorerEmpty, ExplorerError } from '@client/components/Explorer/Explorer';
import {
  countMatches,
  getTargetFolder,
  isSearching,
  matchesSearch,
} from '@client/components/Explorer/tree';
import { displayName } from '@fumblevtt/shared';
import { MenuItem } from '@fluentui/react-components';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { TOKENS_TREE, useTokensState } from '@client/features/tokens/stores/tokens';
import type { TokenLibraryEntry, TokenTemplate } from '@fumblevtt/shared';
import {
  ArrowClockwiseRegular,
  BotRegular,
  FolderAddRegular,
  PersonAddRegular,
  SearchRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayerTokensSection } from './PlayerTokensSection';
import { PlayerTokenEditor } from './PlayerTokenEditor';
import { type TokenEditorDraft, TokenEditor } from './TokenEditor';
import { useTokensExplorer } from '../hooks/useTokensExplorer';
import { type TokenPlayer, usePlayerTokens } from '../hooks/usePlayerTokens';
import type { PlayerDTO } from '@server/modules/player/model';

const NO_ENTRIES: TokenLibraryEntry[] = [];

export function TokensDrawer({
  onPlaceToken,
  onPlacePlayerToken,
}: {
  onPlaceToken: (entry: TokenLibraryEntry) => void;
  onPlacePlayerToken: (player: TokenPlayer) => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const { data = NO_ENTRIES, isSuccess, isError } = useTokens(roomId);
  const { create, save } = useTokenMutations(roomId);
  const playerTokens = usePlayerTokens(roomId);
  const playerIds = new Set(playerTokens.players.map((player) => player.id));
  const entries = data.filter(
    (entry) => !entry.token?.playerId || !playerIds.has(entry.token.playerId),
  );
  const [draft, setDraft] = useState<TokenEditorDraft | null>(null);
  const [playerDraft, setPlayerDraft] = useState<{
    player: PlayerDTO;
    entry: TokenLibraryEntry;
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const explorer = useTokensExplorer({
    entries,
    onEdit: (entry) => setDraft({ entry, parentPath: entry.parentPath }),
    onPlace: onPlaceToken,
    onCreateToken: (parentPath) => setDraft({ parentPath }),
  });
  const { store } = explorer.adapter;
  const search = useTokensState((state) => state.search);
  const creating = useTokensState((state) => state.pendingCreate !== null);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, TOKENS_TREE, entries);

  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('tokens.errors.save'), text: error.message });

  const selectedFolder = () => {
    const selected = explorer.actions.selected();
    const [only] = selected;
    return selected.length === 1 ? getTargetFolder(only?.item) : null;
  };

  const editPlayerToken = (player: PlayerDTO) => {
    playerTokens.ensure(player).then((entry) => setPlayerDraft({ player, entry }), showError);
  };

  const savePlayerToken = (token: TokenTemplate) => {
    if (!playerDraft?.entry.id) return;
    save.mutate(
      { id: playerDraft.entry.id, token },
      { onSuccess: () => setPlayerDraft(null), onError: showError },
    );
  };

  const saveDraft = (token: TokenTemplate) => {
    if (!draft) return;
    const options = {
      onSuccess: (entry: TokenLibraryEntry) => {
        const state = store.getState();
        if (draft.entry?.path && draft.entry.path !== entry.path) {
          state.followPath(TOKENS_TREE, draft.entry.path, entry.path);
        }
        if (entry.parentPath) state.openFolder(TOKENS_TREE, entry.parentPath);
        state.select([itemKey(TOKENS_TREE, entry)]);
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

  const searching = isSearching(search);
  const playerMatches = playerTokens.players.filter((player) =>
    matchesSearch(displayName(player), search),
  ).length;
  const matches = countMatches(entries, search) + (searching ? playerMatches : 0);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).tokens });
    void queryClient.invalidateQueries({ queryKey: queryKeys.room(roomId).users });
  };

  return (
    <Explorer
      {...drop}
      id="tokens"
      title={t('tokens.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
      resultCount={matches}
      libraryMenu={
        <>
          <MenuItem
            icon={<PersonAddRegular />}
            onClick={() => setDraft({ parentPath: null })}
          >
            {t('tokens.new')}
          </MenuItem>
          <MenuItem
            icon={<FolderAddRegular />}
            onClick={() =>
              store.getState().beginCreate({ tree: TOKENS_TREE, kind: 'folder', parentPath: null })
            }
          >
            {t('tokens.newFolder')}
          </MenuItem>
        </>
      }
      overlay={
        <ExplorerDropOverlay
          store={store}
          rootLabel={() => t('explorer.library')}
          describe={(count) => t('tokens.drop.files', { count })}
          rejected={t('tokens.drop.rejected')}
        />
      }
      footer={
        searching && playerMatches === 0 ? undefined : (
          <PlayerTokensSection
            key="players"
            playerTokens={playerTokens}
            onPlace={onPlacePlayerToken}
            onEdit={editPlayerToken}
          />
        )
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
            onClick={() =>
              store
                .getState()
                .beginCreate({ tree: TOKENS_TREE, kind: 'folder', parentPath: selectedFolder() })
            }
          />
          <IconAction
            label={t('common.refresh')}
            icon={<ArrowClockwiseRegular />}
            onClick={refresh}
          />
          <IconAction
            label={t('tokens.collapse')}
            icon={<SubtractSquareMultipleRegular />}
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = '';
          void explorer.actions.upload(TOKENS_TREE, files, null);
        }}
      />
      {isError && (
        <ExplorerError
          message={t('tokens.errors.load')}
          onRetry={refresh}
        />
      )}
      {isSuccess && !entries.length && !searching && !creating && (
        <ExplorerEmpty
          icon={<BotRegular />}
          title={t('tokens.empty.title')}
          body={t('tokens.empty.body')}
          cards={[
            {
              key: 'token',
              icon: <PersonAddRegular />,
              label: t('tokens.new'),
              description: t('tokens.empty.newTokenHint'),
              onClick: () => setDraft({ parentPath: null }),
            },
            {
              key: 'folder',
              icon: <FolderAddRegular />,
              label: t('tokens.newFolder'),
              description: t('tokens.empty.newFolderHint'),
              onClick: () =>
                store
                  .getState()
                  .beginCreate({ tree: TOKENS_TREE, kind: 'folder', parentPath: null }),
            },
          ]}
          drop={{
            title: t('tokens.empty.dropTitle'),
            description: t('tokens.empty.dropHint'),
            onChoose: () => fileInput.current?.click(),
          }}
        />
      )}
      {searching && matches === 0 && (
        <ExplorerEmpty
          icon={<SearchRegular />}
          title={t('tokens.noResults', { query: search.trim() })}
          body={t('tokens.noResultsBody')}
          cards={[
            {
              key: 'create',
              icon: <PersonAddRegular />,
              label: t('tokens.createNamed', { name: search.trim() }),
              description: t('tokens.createNamedHint'),
              onClick: () => setDraft({ parentPath: null, name: search.trim() }),
            },
          ]}
          links={[
            { label: t('explorer.clearSearch'), onClick: () => store.getState().setSearch('') },
          ]}
        />
      )}
      <FileExplorerTree
        adapter={explorer.adapter}
        actions={explorer.actions}
        tree={TOKENS_TREE}
        items={entries}
        label={t('tokens.title')}
      />

      {draft && (
        <TokenEditor
          key={draft.entry?.path ?? `new:${draft.parentPath}`}
          draft={draft}
          pending={create.isPending || save.isPending}
          onSave={saveDraft}
          onClose={() => setDraft(null)}
        />
      )}
      {playerDraft?.entry.token && (
        <PlayerTokenEditor
          key={playerDraft.player.id}
          token={playerDraft.entry.token}
          player={playerDraft.player}
          pending={save.isPending}
          onSave={savePlayerToken}
          onClose={() => setPlayerDraft(null)}
        />
      )}
    </Explorer>
  );
}
