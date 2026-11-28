import type { SidePanel } from '@client/lib/sidePanels';
import { RolePermission } from '@fumblevtt/shared';
import { DiceIcon } from './components/DiceIcon';
import { DicePanel } from './components/DicePanel';

export const dicePanel: SidePanel = {
  id: 'dice',
  title: 'dice.title',
  icon: { active: <DiceIcon name="d20" />, inactive: <DiceIcon name="d20" /> },
  side: 'left',
  isAvailable: ({ can }) => can(RolePermission.RollDice),
  render: () => <DicePanel />,
};
