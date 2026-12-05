import {
  ExplorerMessage,
  ExplorerSection,
  useExplorerTreeStyles,
} from '@client/components/Explorer/Explorer';
import { matchesSearch } from '@client/components/Explorer/tree';
import { useTokensState } from '@client/features/tokens/stores/tokens';
import { displayName } from '@fumblevtt/shared';
import { FlatTree } from '@fluentui/react-components';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlayerTokenItem } from './PlayerTokenItem';
import type { TokenPlayer, usePlayerTokens } from '../hooks/usePlayerTokens';
import type { PlayerDTO } from '@server/modules/player/model';

export function PlayerTokensSection({
  playerTokens,
  onPlace,
  onEdit,
}: {
  playerTokens: ReturnType<typeof usePlayerTokens>;
  onPlace: (player: TokenPlayer) => void;
  onEdit: (player: PlayerDTO) => void;
}) {
  const { t } = useTranslation();
  const treeClasses = useExplorerTreeStyles();
  const [open, setOpen] = useState(true);
  const search = useTokensState((state) => state.search);
  const { players, tokenOf } = playerTokens;
  const shown = players.filter((player) => matchesSearch(displayName(player), search));

  return (
    <ExplorerSection
      title={t('tokens.players')}
      count={shown.length}
      open={open}
      onOpenChange={setOpen}
    >
      {shown.length ? (
        <FlatTree
          className={treeClasses.tree}
          aria-label={t('tokens.players')}
        >
          {shown.map((player, index) => (
            <PlayerTokenItem
              key={player.id}
              player={player}
              entry={tokenOf(player.id)}
              position={index + 1}
              count={shown.length}
              onPlace={() => onPlace(player)}
              onEdit={() => onEdit(player)}
            />
          ))}
        </FlatTree>
      ) : (
        <ExplorerMessage>{t('tokens.noPlayers')}</ExplorerMessage>
      )}
    </ExplorerSection>
  );
}
