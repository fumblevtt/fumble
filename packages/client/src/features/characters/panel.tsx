import type { SidePanel } from '@client/lib/sidePanels';
import { ContactCardFilled, ContactCardRegular } from '@fluentui/react-icons';
import { CharactersDrawer } from './components/CharactersDrawer';

export const charactersPanel: SidePanel = {
  id: 'characters',
  title: 'characters.title',
  icon: { active: <ContactCardFilled />, inactive: <ContactCardRegular /> },
  side: 'left',
  render: () => <CharactersDrawer />,
};
