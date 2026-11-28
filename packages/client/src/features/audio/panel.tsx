import type { SidePanel } from '@client/lib/sidePanels';
import { MusicNote2Filled, MusicNote2Regular } from '@fluentui/react-icons';
import { AudioDrawer } from './components/AudioDrawer';

export const audioPanel: SidePanel = {
  id: 'audio',
  title: 'audio.title',
  icon: { active: <MusicNote2Filled />, inactive: <MusicNote2Regular /> },
  side: 'left',
  isAvailable: ({ isAdmin }) => isAdmin,
  render: () => <AudioDrawer />,
};
