import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { OpenInNewWindowMenuItem } from '@client/components/Explorer/OpenInNewWindowMenuItem';
import { useRoomId } from '@client/components/Room/RoomContext';
import { MenuDivider, MenuItem } from '@fluentui/react-components';
import {
  ArrowDownloadRegular,
  ClipboardPasteRegular,
  CopyRegular,
  CutRegular,
  DeleteRegular,
  EditRegular,
  FolderAddRegular,
  OpenRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { useTranslation } from 'react-i18next';
import { type CharacterEntry, useExportCharacter } from '../api/characters';
import { NewCharacterMenuItems } from './NewCharacter';

export type ClipboardAction = 'cut' | 'copy' | 'paste';

export function CharacterContextMenu({
  entry,
  position,
  onClose,
  canManage,
  canPaste,
  onOpen,
  onCreate,
  onClipboard,
  onDelete,
  onRename,
  onReveal,
}: {
  entry: CharacterEntry;
  position: ContextMenuPosition | null;
  onClose: () => void;
  canManage: boolean;
  canPaste: boolean;
  onOpen: () => void;
  onCreate: (itemType: 'character' | 'folder', moduleId?: string) => void;
  onClipboard: (action: ClipboardAction) => void;
  onDelete: () => void;
  onRename?: () => void;
  onReveal?: () => void;
}) {
  const { t } = useTranslation();
  const exportCharacter = useExportCharacter(useRoomId());

  return (
    <ContextMenu
      position={position}
      onClose={onClose}
    >
      {entry.isFolder ? (
        canManage && (
          <>
            <NewCharacterMenuItems onCreate={(moduleId) => onCreate('character', moduleId)} />
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => onCreate('folder')}
            >
              {t('characters.newFolder')}
            </MenuItem>
          </>
        )
      ) : (
        <>
          <MenuItem
            icon={<OpenRegular />}
            onClick={onOpen}
          >
            {t('characters.open')}
          </MenuItem>
          <MenuItem
            icon={<ArrowDownloadRegular />}
            onClick={() => entry.id && exportCharacter.mutate(entry.id)}
          >
            {t('characters.export')}
          </MenuItem>
        </>
      )}
      {!entry.isFolder && entry.id && (
        <>
          <MenuDivider />
          <OpenInNewWindowMenuItem
            kind="character"
            id={entry.id}
          />
          <MenuDivider />
          <CopyLinkMenuItem
            kind="character"
            id={entry.id}
          />
        </>
      )}
      {onReveal && (
        <MenuItem
          icon={<TextBulletListTreeRegular />}
          onClick={onReveal}
        >
          {t('characters.revealInTree')}
        </MenuItem>
      )}
      {canManage && (
        <>
          <MenuDivider />
          <MenuItem
            icon={<CutRegular />}
            secondaryContent={t('characters.shortcut.cut')}
            onClick={() => onClipboard('cut')}
          >
            {t('characters.cut')}
          </MenuItem>
          <MenuItem
            icon={<CopyRegular />}
            secondaryContent={t('characters.shortcut.copy')}
            onClick={() => onClipboard('copy')}
          >
            {t('characters.copy')}
          </MenuItem>
          {canPaste && (
            <MenuItem
              icon={<ClipboardPasteRegular />}
              secondaryContent={t('characters.shortcut.paste')}
              onClick={() => onClipboard('paste')}
            >
              {t('characters.paste')}
            </MenuItem>
          )}
          <MenuDivider />
          {entry.isFolder && onRename && (
            <MenuItem
              icon={<EditRegular />}
              secondaryContent="F2"
              onClick={onRename}
            >
              {t('common.rename')}
            </MenuItem>
          )}
          <MenuItem
            icon={<DeleteRegular />}
            secondaryContent={t('characters.shortcut.delete')}
            onClick={onDelete}
          >
            {t('common.delete')}
          </MenuItem>
        </>
      )}
    </ContextMenu>
  );
}
