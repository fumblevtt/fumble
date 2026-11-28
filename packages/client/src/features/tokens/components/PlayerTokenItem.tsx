import { createPlayerTokenTemplate, displayName, type TokenLibraryEntry } from '@fumblevtt/shared';
import { makeStyles, MenuItem } from '@fluentui/react-components';
import { AddRegular, EditRegular } from '@fluentui/react-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, type ContextMenuPosition } from '@client/components/Explorer/ContextMenu';
import { TreeRow } from '@client/components/Explorer/TreeRow';
import { PLAYER_TOKEN_DRAG_TYPE } from '../utils/tokenImage';
import { TokenPortrait } from './TokenPortrait';
import type { TokenPlayer } from '../hooks/usePlayerTokens';

const useStyles = makeStyles({
  name: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

export function PlayerTokenItem({
  player,
  entry,
  position,
  count,
  onPlace,
  onEdit,
}: {
  player: TokenPlayer;
  entry: TokenLibraryEntry | undefined;
  position: number;
  count: number;
  onPlace: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const classes = useStyles();
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const name = displayName(player);
  const token = entry?.token ?? createPlayerTokenTemplate(player, player.avatarUrl ?? null);

  return (
    <>
      <TreeRow
        value={player.id}
        aria-posinset={position}
        aria-setsize={count}
        level={1}
        isFolder={false}
        icon={
          <TokenPortrait
            token={token}
            size={16}
          />
        }
        rowProps={{
          draggable: true,
          onDragStart: (event) => {
            event.dataTransfer.setData(PLAYER_TOKEN_DRAG_TYPE, player.id);
            event.dataTransfer.effectAllowed = 'copy';
          },
        }}
        onDoubleClick={onEdit}
        onContextMenu={(event) => {
          event.preventDefault();
          setContextMenu({ x: event.clientX, y: event.clientY });
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || event.key !== 'Enter') return;
          event.preventDefault();
          onPlace();
        }}
      >
        <span className={classes.name}>{name}</span>
      </TreeRow>

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      >
        <MenuItem
          icon={<AddRegular />}
          secondaryContent="Enter"
          onClick={onPlace}
        >
          {t('tokens.place')}
        </MenuItem>
        <MenuItem
          icon={<EditRegular />}
          onClick={onEdit}
        >
          {t('tokens.edit')}
        </MenuItem>
      </ContextMenu>
    </>
  );
}
