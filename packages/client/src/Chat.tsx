import { Button, makeStyles, shorthands, Textarea } from '@fluentui/react-components';
import { SendRegular } from '@fluentui/react-icons';
import { useState } from 'react';

const useStyles = makeStyles({
  chat: {
    zIndex: 10000,
    width: '320px',
    borderLeft: '1px solid #ddd',
    display: 'flex',
    flexDirection: 'column',
    background: 'white',
  },
  chatList: {
    flex: 1,
    overflowY: 'auto',
    ...shorthands.padding('12px'),
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    fontSize: '14px',
  },
  chatInputWrap: {
    flexDirection: 'column',
    gap: '2px',
    padding: '1px',
    borderTop: '1px solid #ddd',
    display: 'flex',
  },
  input: {},
  btn: {},
});

export function Chat({ messages, sendMessage }) {
  const classes = useStyles();
  const [input, setInput] = useState('');

  return (
    <aside className={classes.chat}>
      <div className={classes.chatList}>
        {messages.map(m => (
          <div key={m.timestamp + m.id}>
            <strong>{m.username}:</strong> {m.message}
          </div>
        ))}
      </div>
      <div className={classes.chatInputWrap}>
        <Textarea
          value={input}
          className={classes.input}
          onChange={e => setInput(e.target.value)}
        />
        <Button
          className={classes.btn}
          icon={<SendRegular />}
          onClick={() => {
            sendMessage(input);
            setInput('');
          }}>
          Send
        </Button>
      </div>
    </aside>
  );
}

