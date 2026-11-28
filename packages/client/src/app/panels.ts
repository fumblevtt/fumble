import { audioPanel } from '@client/features/audio/panel';
import { charactersPanel } from '@client/features/characters/panel';
import { chatPanel } from '@client/features/chat/panel';
import { dicePanel } from '@client/features/dice/panel';
import { notesPanel } from '@client/features/notes/panel';
import { scenesPanel } from '@client/features/scenes/panel';
import { tokensPanel } from '@client/features/tokens/panel';
import { registerSidePanel } from '@client/lib/sidePanels';

export function registerBuiltInPanels(): void {
  for (const panel of [
    scenesPanel,
    notesPanel,
    tokensPanel,
    audioPanel,
    charactersPanel,
    dicePanel,
    chatPanel,
  ]) {
    registerSidePanel(panel);
  }
}
