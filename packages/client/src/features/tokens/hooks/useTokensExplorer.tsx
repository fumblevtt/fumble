import { useTokenMutations } from '@client/api/tokens';
import {
  type ExplorerAdapter,
  useExplorerActions,
} from '@client/components/Explorer/core/useExplorerActions';
import { isImageFile } from '@client/components/Explorer/files';
import { useRoomId } from '@client/components/Room/RoomContext';
import { DEFAULT_TOKEN, type TokenLibraryEntry } from '@fumblevtt/shared';
import { readTokenImage } from '@client/utils/userAppearance';
import {
  AddRegular,
  ErrorCircleRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
} from '@fluentui/react-icons';
import { MenuItem } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { TokenPortrait } from '../components/TokenPortrait';
import { TOKENS_TREE, useTokensStore } from '../stores/tokens';
import { TOKEN_DRAG_TYPE } from '../utils/tokenImage';

export function useTokensExplorer({
  entries,
  onEdit,
  onPlace,
  onCreateToken,
}: {
  entries: readonly TokenLibraryEntry[];
  onEdit: (entry: TokenLibraryEntry) => void;
  onPlace: (entry: TokenLibraryEntry) => void;
  onCreateToken: (parentPath: string | null) => void;
}) {
  const { t } = useTranslation();
  const roomId = useRoomId();
  const store = useTokensStore();
  const mutations = useTokenMutations(roomId);

  const adapter: ExplorerAdapter<TokenLibraryEntry> = {
    id: 'token',
    store,
    items: entries.map((item) => ({ tree: TOKENS_TREE, item })),
    files: {
      rename: (_tree, item, name) => mutations.rename.mutateAsync({ path: item.path, name }),
      move: (from, _tree, parentPath) =>
        mutations.move.mutateAsync({ path: from.item.path, parentPath }),
      copy: (from, _tree, parentPath) =>
        mutations.copy.mutateAsync({ path: from.item.path, parentPath }),
      trash: (_tree, item) => mutations.remove.mutateAsync(item.path),
      restore: (_tree, trashId) => mutations.restore.mutateAsync(trashId),
    },
    create: (_tree, { name, parentPath }) =>
      mutations.create.mutateAsync({ name, parentPath, isFolder: true }),
    upload: async (_tree, files, parentPath) => {
      const images = files.filter((file) => file.type.startsWith('image/'));
      const created: TokenLibraryEntry[] = [];
      for (const file of images) {
        const image = await readTokenImage(file);
        const name = file.name.replace(/\.[^.]+$/, '');
        created.push(
          await mutations.create.mutateAsync({
            name,
            parentPath,
            isFolder: false,
            token: { ...DEFAULT_TOKEN, name, image },
          }),
        );
      }
      return created;
    },
    createKinds: [
      {
        kind: 'folder',
        isFolder: true,
        label: t('tokens.newFolder'),
        inputLabel: t('tokens.newFolder'),
        icon: <FolderAddRegular />,
      },
    ],
    acceptsFile: isImageFile,
    description: (item) =>
      item.token && !item.isFolder ? `${item.token.width}×${item.token.height}` : undefined,
    fixedDescription: true,
    clipboard: ['cut', 'copy'],
    crossTree: false,
    icon: (item, open) =>
      item.isFolder ? (
        open ? (
          <FolderOpenRegular />
        ) : (
          <FolderRegular />
        )
      ) : item.token ? (
        <TokenPortrait
          token={item.token}
          size={16}
        />
      ) : (
        <ErrorCircleRegular aria-label={t('tokens.errors.image')} />
      ),
    open: ({ item }, { preview }) => {
      if (!preview) onEdit(item);
    },
    dragData: (item) =>
      item.id && !item.isFolder ? { type: TOKEN_DRAG_TYPE, value: item.id } : null,
    menuItems: (items) => {
      const [single] = items;
      if (items.length !== 1 || !single) return null;
      return single.item.isFolder ? (
        <MenuItem
          icon={<AddRegular />}
          onClick={() => onCreateToken(single.item.path)}
        >
          {t('tokens.new')}
        </MenuItem>
      ) : (
        <MenuItem
          icon={<AddRegular />}
          onClick={() => onPlace(single.item)}
        >
          {t('tokens.place')}
        </MenuItem>
      );
    },
  };

  return { adapter, actions: useExplorerActions(adapter) };
}
