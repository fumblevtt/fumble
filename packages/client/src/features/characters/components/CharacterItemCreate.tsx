import type { TreeEntry } from '@fumblevtt/shared';
import { folderAncestry } from '@client/components/Explorer/paths';
import { focusNameInput, TreeRow, useRenameInputStyles } from '@client/components/Explorer/TreeRow';
import { useRoomId } from '@client/components/Room/RoomContext';
import { showToast } from '@client/components/Toast/toast.service';
import { fetchSheetModule } from '@client/hooks/useSheetModule';
import { useTabsStore } from '@client/stores/tabs';
import { DocumentPersonRegular, FolderRegular } from '@fluentui/react-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCharacterMutations } from '../api/characters';
import { type PendingCreate, useCharacterTreeStore } from '../stores/characterTree';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function CharacterItemCreate({
  pending,
  entries,
}: {
  pending: PendingCreate;
  entries: readonly TreeEntry[];
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const classes = useRenameInputStyles();
  const store = useCharacterTreeStore();
  const tabs = useTabsStore();
  const { create } = useCharacterMutations(roomId);
  const [loading, setLoading] = useState(false);
  const isFolder = pending.itemType === 'folder';
  const level = pending.parentPath ? folderAncestry(pending.parentPath).length + 1 : 1;
  const siblingCount = entries.filter((entry) => entry.parentPath === pending.parentPath).length;

  const fail = (message: string) => {
    store.getState().endCreate();
    showToast({ intent: 'error', title: t('characters.error.createCharacter'), text: message });
  };

  const createData = async (name: string) => {
    if (!pending.moduleId) return null;
    const sheetModule = await fetchSheetModule(roomId, pending.moduleId);
    const data = sheetModule?.createData(name);
    return isRecord(data) ? data : null;
  };

  // Enter and Escape both end up here via blur.
  const commit = async (value: string) => {
    const name = value.trim();
    if (!name) return store.getState().endCreate();

    let data: Record<string, unknown> | undefined;
    if (!isFolder) {
      setLoading(true);
      try {
        data = (await createData(name)) ?? undefined;
      } catch (error) {
        return fail(error instanceof Error ? error.message : t('characters.error.noSheetData'));
      } finally {
        setLoading(false);
      }
      if (!data) return fail(t('characters.error.noSheetData'));
    }
    // The placeholder stays until the new item is in the tree, so nothing flickers.
    create.mutate(
      {
        name,
        parentPath: pending.parentPath,
        isFolder,
        moduleId: isFolder ? undefined : pending.moduleId,
        data,
        playerId: pending.playerId,
      },
      {
        onSuccess: (entry) => {
          store.getState().select({ playerId: pending.playerId, path: entry.path });
          if (entry.id) tabs.getState().open('character', entry.id, { preview: false });
        },
        onSettled: () => store.getState().endCreate(),
      },
    );
  };

  return (
    <TreeRow
      value={isFolder ? 'tempFolder' : 'tempCharacter'}
      parentValue={pending.parentPath ?? undefined}
      aria-posinset={1}
      aria-setsize={siblingCount + 1}
      level={level}
      isFolder={isFolder}
      icon={isFolder ? <FolderRegular /> : <DocumentPersonRegular />}
    >
      <input
        className={classes.input}
        ref={focusNameInput}
        type="text"
        aria-label={isFolder ? t('characters.newFolderName') : t('characters.newCharacterName')}
        disabled={create.isPending || loading}
        onClick={(event) => event.stopPropagation()}
        onBlur={(event) => void commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') event.currentTarget.value = '';
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
        }}
      />
    </TreeRow>
  );
}
