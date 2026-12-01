import { ExplorerSection } from '@client/components/Explorer/Explorer';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CharacterEntry } from '../api/characters';
import {
  CharacterRootMenuItems,
  CharacterTree,
  useCharacterImport,
  useCharacterTreeDrag,
} from './CharacterTree';

export function OtherPlayerCharacters({
  playerId,
  playerName,
  entries,
}: {
  playerId: string;
  playerName: string;
  entries: readonly CharacterEntry[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const drag = useCharacterTreeDrag(playerId, entries);
  const { choose, fileInput } = useCharacterImport(playerId);

  return (
    <div
      {...drag}
      className="flex min-h-0 flex-1 flex-col"
    >
      <ExplorerSection
        title={playerName}
        open={open}
        onOpenChange={setOpen}
        menu={
          <CharacterRootMenuItems
            playerId={playerId}
            onImport={(moduleId) => choose(null, moduleId)}
          />
        }
      >
        {fileInput}
        <CharacterTree
          playerId={playerId}
          ownerName={playerName}
          entries={entries}
          label={t('characters.ownerTree', { name: playerName })}
          onImport={(moduleId) => choose(null, moduleId)}
        />
      </ExplorerSection>
    </div>
  );
}
