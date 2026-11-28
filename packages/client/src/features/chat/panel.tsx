import type { SidePanel } from '@client/lib/sidePanels';
import { ChatFilled, ChatRegular } from '@fluentui/react-icons';
import { ChatSidebar } from './components/ChatSidebar';

export const chatPanel: SidePanel = {
  id: 'chat',
  title: 'chat.title',
  icon: { active: <ChatFilled />, inactive: <ChatRegular /> },
  side: 'right',
  render: () => <ChatSidebar />,
};
