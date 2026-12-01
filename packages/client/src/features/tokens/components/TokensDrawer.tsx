import { useTokenMutations, useTokens } from '@client/api/tokens';
import { queryKeys } from '@client/api/queryKeys';
import {
  FileExplorerTree,
  useExplorerDropZone,
} from '@client/components/Explorer/core/FileExplorerTree';
import { itemKey } from '@client/components/Explorer/core/logic';
import { Explorer, ExplorerMessage } from '@client/components/Explorer/Explorer';
import { getTargetFolder } from '@client/components/Explorer/tree';
import { IconAction } from '@client/components/IconAction';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { TOKENS_TREE, useTokensState } from '@client/features/tokens/stores/tokens';
import type { TokenLibraryEntry, TokenTemplate } from '@fumblevtt/shared';
import {
  ArrowClockwiseRegular,
  FolderAddRegular,
  PersonAddRegular,
  SubtractSquareMultipleRegular,
} from '@fluentui/react-icons';
import { queryClient } from '@client/lib/queryClient';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayerTokensSection } from './PlayerTokensSection';
import { type TokenEditorDraft, TokenEditor } from './TokenEditor';
import { useTokensExplorer } from '../hooks/useTokensExplorer';
import { type TokenPlayer, usePlayerTokens } from '../hooks/usePlayerTokens';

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
  const explorer = useTokensExplorer({
    entries,
    onEdit: (entry) => setDraft({ entry, parentPath: entry.parentPath }),
    onPlace: onPlaceToken,
    onCreateToken: (parentPath) => setDraft({ parentPath }),
  });
  const { store } = explorer.adapter;
  const search = useTokensState((state) => state.search);
  const drop = useExplorerDropZone(explorer.adapter, explorer.actions, TOKENS_TREE, entries);

  const showError = (error: Error) =>
    showToast({ intent: 'error', title: t('tokens.errors.save'), text: error.message });

  const selectedFolder = () => {
    const selected = explorer.actions.selected();
    const [only] = selected;
    return selected.length === 1 ? getTargetFolder(only?.item) : null;
  };

  const editPlayerToken = (player: TokenPlayer) => {
    playerTokens
      .ensure(player)
      .then((entry) => setDraft({ entry, parentPath: entry.parentPath }), showError);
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

  return (
    <Explorer
      {...drop}
      title={t('tokens.title')}
      search={search}
      onSearchChange={store.getState().setSearch}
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
            onClick={() =>
              store
                .getState()
                .beginCreate({ tree: TOKENS_TREE, kind: 'folder', parentPath: selectedFolder() })
            }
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
            onClick={() => store.getState().setOpenFolders(() => [])}
          />
        </>
      }
    >
      {isError && <ExplorerMessage>{t('tokens.errors.load')}</ExplorerMessage>}
      {isSuccess && !entries.length && <ExplorerMessage>{t('tokens.empty')}</ExplorerMessage>}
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
    </Explorer>
  );
}
