import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { CopyLinkMenuItem } from '@client/components/Explorer/CopyLinkMenuItem';
import { activeGuideLevel, isInFolder } from '@client/components/Explorer/paths';
import { folderLabel, type TreeItemPosition } from '@client/components/Explorer/tree';
import {
  focusAndSelectNameInput,
  TreeRow,
  useRenameInputStyles,
} from '@client/components/Explorer/TreeRow';
import type { AudioAction, AudioLibraryEntry } from '@fumblevtt/shared';
import {
  Button,
  makeStyles,
  MenuDivider,
  MenuItem,
  mergeClasses,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import {
  ArrowRepeatAllOffRegular,
  ArrowUploadRegular,
  DeleteRegular,
  ErrorCircleRegular,
  FolderAddRegular,
  FolderOpenRegular,
  FolderRegular,
  MusicNote2Filled,
  MusicNote2Regular,
  PauseRegular,
  PlayRegular,
  RenameRegular,
  StopRegular,
  TextBulletListTreeRegular,
} from '@fluentui/react-icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAudioTreeState, useAudioTreeStore } from '../stores/audioTree';
import type { AudioTrackStatus } from '../utils/audioEngine';

const ACTION_DISPLAY = '--audio-item-action';

import { UploadProgressRing } from './AudioUploadRow';
const useStyles = makeStyles({
  row: {
    [ACTION_DISPLAY]: 'none',
    ':hover': { [ACTION_DISPLAY]: 'flex' },
    ':focus-within': { [ACTION_DISPLAY]: 'flex' },
  },
  playingRow: { [ACTION_DISPLAY]: 'flex' },
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  playing: { color: tokens.colorBrandForeground1 },
  action: {
    display: `var(${ACTION_DISPLAY})`,
    flexShrink: 0,
    minWidth: 'auto',
    width: '20px',
    height: '20px',
    padding: 0,
  },
});

export type AudioTreeItemProps = {
  item: AudioLibraryEntry & TreeItemPosition;
  status: AudioTrackStatus | undefined;
  uploadProgress?: number;
  onControl: (action: AudioAction) => void;
  onRename: (item: AudioLibraryEntry, name: string) => void;
  onDelete: (item: AudioLibraryEntry) => void;
  onUpload: (parentPath: string) => void;
  onReveal?: () => void;
};

export function AudioTreeItem({
  item,
  status,
  uploadProgress,
  onControl,
  onRename,
  onDelete,
  onUpload,
  onReveal,
}: AudioTreeItemProps) {
  const { t } = useTranslation();
  const classes = useStyles();
  const inputClasses = useRenameInputStyles();
  const audioTree = useAudioTreeStore();
  const open = useAudioTreeState((state) => state.openFolders.includes(item.path));
  const selected = useAudioTreeState((state) => state.selectedPath === item.path);
  const guideLevel = useAudioTreeState((state) =>
    activeGuideLevel(item.path, state.selectedPath, state.openFolders),
  );
  const dropTarget = useAudioTreeState((state) =>
    state.dropFolder ? isInFolder(item.path, state.dropFolder) : false,
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const treeItemRef = useRef<HTMLDivElement>(null);
  const isPlaying = !!status && !status.paused && !status.ended && !status.failed;
  const { track } = item;

  const togglePlayback = () => {
    if (!item.id || !track) return;
    onControl([isPlaying ? 'pause' : 'play', item.id]);
  };

  const commitRename = (value: string) => {
    setIsRenaming(false);
    const name = value.trim();
    if (name && name !== item.name) onRename(item, name);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'F2') setIsRenaming(true);
    else if (event.key === 'Delete') onDelete(item);
    else if (event.key === 'Enter' && !item.isFolder) togglePlayback();
    else return;
    event.preventDefault();
  };

  const folderIcon = open ? <FolderOpenRegular /> : <FolderRegular />;
  const trackIcon =
    uploadProgress !== undefined ? (
      <UploadProgressRing
        name={item.name}
        progress={uploadProgress}
      />
    ) : !track || status?.failed ? (
      <ErrorCircleRegular
        aria-label={t(status?.failed ? 'audio.errors.playback' : 'audio.errors.track')}
      />
    ) : isPlaying ? (
      <MusicNote2Filled className={classes.playing} />
    ) : (
      <MusicNote2Regular />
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
        data-audio-item={item.path}
        level={item.level}
        isFolder={!onReveal && item.isFolder}
        description={onReveal && folderLabel(item.parentPath)}
        open={open}
        icon={item.isFolder ? folderIcon : trackIcon}
        selected={selected}
        dropTarget={dropTarget}
        className={mergeClasses(classes.row, isPlaying && classes.playingRow)}
        rowProps={{ draggable: !isRenaming }}
        onClick={() => {
          if (onReveal && item.isFolder) onReveal();
          else audioTree.getState().select(item.path);
        }}
        onDoubleClick={() => {
          if (!item.isFolder && item.id && track) onControl(['play', item.id]);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          audioTree.getState().select(item.path);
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
          <span className={mergeClasses(classes.name, isPlaying && classes.playing)}>
            {item.name}
          </span>
        )}
        {track && !isRenaming && (
          <Tooltip
            content={isPlaying ? t('audio.pause') : t('audio.play')}
            relationship="label"
          >
            <Button
              className={classes.action}
              appearance="subtle"
              size="small"
              icon={isPlaying ? <PauseRegular /> : <PlayRegular />}
              onClick={(event) => {
                event.stopPropagation();
                togglePlayback();
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            />
          </Tooltip>
        )}
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        {item.isFolder ? (
          <>
            <MenuItem
              icon={<ArrowUploadRegular />}
              onClick={() => onUpload(item.path)}
            >
              {t('audio.uploadHere')}
            </MenuItem>
            <MenuItem
              icon={<FolderAddRegular />}
              onClick={() => audioTree.getState().beginCreateFolder(item.path)}
            >
              {t('audio.newFolder')}
            </MenuItem>
          </>
        ) : (
          track && (
            <>
              <MenuItem
                icon={isPlaying ? <PauseRegular /> : <PlayRegular />}
                secondaryContent="Enter"
                onClick={togglePlayback}
              >
                {isPlaying ? t('audio.pause') : t('audio.play')}
              </MenuItem>
              <MenuItem
                icon={<ArrowRepeatAllOffRegular />}
                onClick={() => item.id && onControl(['playOnce', item.id])}
              >
                {t('audio.playOnce')}
              </MenuItem>
              {status && item.id && (
                <MenuItem
                  icon={<StopRegular />}
                  onClick={() => item.id && onControl(['stop', item.id])}
                >
                  {t('audio.stop')}
                </MenuItem>
              )}
            </>
          )
        )}
        {!item.isFolder && item.id && (
          <CopyLinkMenuItem
            kind="audio"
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
