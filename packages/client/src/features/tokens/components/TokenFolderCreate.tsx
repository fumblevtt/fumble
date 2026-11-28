import { useTokenMutations, useTokens } from '@client/api/tokens';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { useTokensStore } from '@client/features/tokens/stores/tokens';
import { FolderRegular } from '@fluentui/react-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { folderAncestry } from '@client/components/Explorer/paths';
import { uniqueName } from '@client/components/Explorer/tree';
import { focusNameInput, TreeRow, useRenameInputStyles } from '@client/components/Explorer/TreeRow';

export function TokenFolderCreate({ parentPath }: { parentPath: string | null }) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const classes = useRenameInputStyles();
  const tokensStore = useTokensStore();
  const { data: entries } = useTokens(roomId);
  const { create } = useTokenMutations(roomId);
  const finished = useRef(false);
  const siblings = entries?.filter((entry) => entry.parentPath === parentPath) ?? [];

  const commit = (value: string) => {
    if (finished.current) return;
    finished.current = true;
    const name =
      value.trim() ||
      uniqueName(
        t('tokens.newFolder'),
        siblings.map((entry) => entry.name),
      );
    create.mutate(
      { name, parentPath, isFolder: true },
      {
        onSuccess: (folder) => {
          const state = tokensStore.getState();
          state.endCreateFolder();
          state.select(folder.path);
        },
        onError: (error) => {
          tokensStore.getState().endCreateFolder();
          showToast({ intent: 'error', title: t('tokens.errors.save'), text: error.message });
        },
      },
    );
  };

  return (
    <TreeRow
      value="pendingTokenFolder"
      parentValue={parentPath ?? undefined}
      aria-posinset={1}
      aria-setsize={siblings.length + 1}
      level={parentPath ? folderAncestry(parentPath).length + 1 : 1}
      isFolder
      icon={<FolderRegular />}
    >
      <input
        className={classes.input}
        ref={focusNameInput}
        type="text"
        placeholder={t('tokens.newFolder')}
        aria-label={t('tokens.newFolder')}
        disabled={create.isPending}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') commit(event.currentTarget.value);
          if (event.key !== 'Escape') return;
          finished.current = true;
          tokensStore.getState().endCreateFolder();
        }}
      />
    </TreeRow>
  );
}
