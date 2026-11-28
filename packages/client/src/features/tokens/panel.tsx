import type { SidePanel } from '@client/lib/sidePanels';
import { BotFilled, BotRegular } from '@fluentui/react-icons';
import { TokensDrawer } from './components/TokensDrawer';

export const tokensPanel: SidePanel = {
  id: 'tokens',
  title: 'tokens.title',
  icon: { active: <BotFilled />, inactive: <BotRegular /> },
  side: 'left',
  isAvailable: ({ isAdmin }) => isAdmin,
  render: ({ placeToken, placePlayerToken }) => (
    <TokensDrawer
      onPlaceToken={placeToken}
      onPlacePlayerToken={placePlayerToken}
    />
  ),
};
