import type { SidePanel } from '@client/lib/sidePanels';
import { ChatFilled, ChatRegular } from '@fluentui/react-icons';
import { CHAT_PANEL, ChatSidebar } from './components/ChatSidebar';
import { useUnreadChat } from './stores/unread';

export const chatPanel: SidePanel = {
  id: CHAT_PANEL,
  title: 'chat.title',
  icon: { active: <ChatFilled />, inactive: <ChatRegular /> },
  side: 'right',
  useBadge: () => useUnreadChat((state) => state.count),
  render: () => <ChatSidebar />,
};
