import type { SidePanel } from '@client/lib/sidePanels';
import { CounterBadge, makeStyles } from '@fluentui/react-components';
import { ChatFilled, ChatRegular } from '@fluentui/react-icons';
import { ChatSidebar } from './components/ChatSidebar';
import { useUnreadChat } from './stores/unread';

const useStyles = makeStyles({
  icon: { position: 'relative', display: 'inline-flex' },
  badge: { position: 'absolute', top: '-6px', right: '-8px' },
});

function ChatIcon({ active }: { active?: boolean }) {
  const classes = useStyles();
  const count = useUnreadChat((state) => state.count);
  return (
    <span className={classes.icon}>
      {active ? <ChatFilled /> : <ChatRegular />}
      <CounterBadge
        className={classes.badge}
        count={count}
        color="danger"
        size="small"
      />
    </span>
  );
}

export const chatPanel: SidePanel = {
  id: 'chat',
  title: 'chat.title',
  icon: { active: <ChatIcon active />, inactive: <ChatIcon /> },
  side: 'right',
  render: () => <ChatSidebar />,
};
