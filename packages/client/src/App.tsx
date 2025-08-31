import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Excalidraw, MainMenu, restoreElements } from '@excalidraw/excalidraw';
import { io, Socket } from 'socket.io-client';
import { ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import { throttle } from './util';
import { makeStyles, shorthands } from '@fluentui/react-components';

const SERVER_URL = import.meta.env.VITE_SERVER_URL;

function useRoomId() {
  const params = new URLSearchParams(location.search);
  return params.get('room') || 'demo';
}

function useUsername() {
  const cached = localStorage.getItem('username');
  if (cached) return cached;
  const name = `user_${Math.random().toString(36).slice(2, 6)}`;
  localStorage.setItem('username', name);
  return name;
}

const useStyles = makeStyles({
  container: { display: 'flex', width: '100vw', height: '100vh' },
  board: { flex: 1, minWidth: 0, position: 'relative' }, // anchor overlay
  overlay: { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1000 },
  pointer: { position: 'absolute', transform: 'translate(-50%, -50%)' },
  dot: { width: '10px', height: '10px', borderRadius: '999px', boxShadow: '0 0 0 2px rgba(0,0,0,0.1)' },
  label: {
    position: 'absolute',
    left: '12px',
    top: '-18px',
    fontSize: '12px',
    lineHeight: '1',
    background: 'rgba(255,255,255,0.85)',
    ...shorthands.border('1px', 'solid', '#ddd'),
    ...shorthands.borderRadius('4px'),
    ...shorthands.padding('2px', '6px'),
    whiteSpace: 'nowrap',
  },
  chat: { width: '320px', maxWidth: '40vw', borderLeft: '1px solid #ddd', display: 'flex', flexDirection: 'column' },
  chatHeader: { ...shorthands.padding('12px'), fontWeight: 500, borderBottom: '1px solid #ddd' },
  chatList: {
    flex: 1,
    overflowY: 'auto',
    ...shorthands.padding('12px'),
    display: 'flex',
    flexDirection: 'column',
    rowGap: '8px',
    fontSize: '14px',
  },
  chatInputWrap: { ...shorthands.padding('12px'), borderTop: '1px solid #ddd', display: 'flex', columnGap: '8px' },
  input: { flex: 1, border: '1px solid #ccc', ...shorthands.padding('4px', '8px'), borderRadius: '4px' },
  btn: {
    border: '1px solid #ccc',
    borderRadius: '4px',
    ...shorthands.padding('4px', '12px'),
    background: '#f9f9f9',
    cursor: 'pointer',
  },
});

export default function App() {
  const roomId = useRoomId();
  const username = useUsername();
  const classes = useStyles();
  const [myId, setMyId] = useState<string>('');

  const excaliRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [messages, setMessages] = useState<Array<{ id: string; username: string; message: string; ts: number }>>([]);
  const [input, setInput] = useState('');

  const [pointersRef, setPointersRef] = useState<
    Record<string, { id: string; username: string; x: number; y: number; ts: number }>
  >({});

  // connect socket
  useEffect(() => {
    const s = io(SERVER_URL, { transports: ['websocket'] });
    setSocket(s);
    s.emit('join-room', { roomId, username });

    s.on('connect', () => {
      setMyId(s.id!);
    });

    s.on('scene:init', snapshot => {
      excaliRef.current?.updateScene(snapshot);
    });

    s.on('scene:update', ({ scene }) => {
      console.log(scene);
      excaliRef.current?.updateScene({ ...scene, commitToHistory: true });
    });

    s.on(
      'scene:pointer',
      ({ pointer, id, username: un, ts }: { pointer: { x: number; y: number }; id: string; username: string; ts: number }) => {
        console.log({ id, username: un, x: pointer.x, y: pointer.y, ts });
        setPointersRef(p => ({ ...p, [id]: { id, username: un, x: pointer.x, y: pointer.y, ts } }));
        // schedule a light re-render (no state churn on every packet)
      },
    );

    s.on('chat:message', payload => {
      setMessages(m => [...m, payload].slice(-200));
    });

    return () => {
      s.disconnect();
    };
  }, [roomId, username]);

  // Excalidraw onChange -> broadcast
  const onChange = useCallback<ExcalidrawProps['onChange']>(
    (elements, appState, files) => {
      if (!socket) return;
      const scene = { elements, appState: { ...appState, collaborators: undefined }, files };
      // socket.emit('scene:update', { roomId, scene, source: 'client' });
    },
    [socket, roomId],
  );

  const sendMessage = useCallback(() => {
    if (!socket || !input.trim()) return;
    socket.emit('chat:message', { roomId, username, message: input.trim() });
    setInput('');
  }, [socket, input, roomId, username]);

  const layout = useMemo(
    () => ({
      container: 'w-screen h-screen flex',
      board: 'w-[600px] h-[600px]',
      chat: 'w-[320px] max-w-[40vw] border-l border-gray-200 flex flex-col',
      chatHeader: 'p-3 font-medium border-b',
      chatList: 'flex-1 overflow-y-auto p-3 space-y-2 text-sm',
      chatInputWrap: 'p-3 border-t flex gap-2',
      input: 'flex-1 border rounded px-2 py-1',
      btn: 'border rounded px-3',
    }),
    [],
  );

  const onPointer = useCallback(
    throttle<ExcalidrawProps['onPointerUpdate']>(
      payload => {
        if (!socket) return;
        console.log(payload);
        socket.emit('scene:pointer', { pointer: payload.pointer, roomId, source: 'client', username });
      },
      (1 / 60) * 1000,
    ),
    [excaliRef, socket],
  );

  return (
    <div className={classes.container}>
      <div className={classes.board}>
        <Excalidraw
          excalidrawAPI={api => (excaliRef.current = api)}
          onChange={onChange}
          onPointerUpdate={onPointer}
          initialData={{ elements: [], appState: { name: `Room: ${roomId}` }, scrollToContent: true }}>
          <MainMenu>
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.Export />
          </MainMenu>
        </Excalidraw>
        <div className={classes.overlay}>
          {Object.values(pointersRef)
            .filter(p => p.id !== myId)
            .map(p => {
              // const pos = sceneToViewport(p.x, p.y);
              // const color = colorFor(p.id);
              console.log(p);
              return (
                <div
                  key={p.id}
                  className={classes.pointer}
                  style={{ left: p.x, top: p.y }}>
                  <div
                    className={classes.dot}
                    style={{ background: 'red' }}
                  />
                  <div
                    className={classes.label}
                    style={{ borderColor: 'red' }}>
                    {p.username}
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      <aside className={layout.chat}>
        <div className={layout.chatHeader}>Chat — Room {roomId}</div>
        <div className={layout.chatList}>
          {messages.map(m => (
            <div key={m.ts + m.id}>
              <strong>{m.username}:</strong> {m.message}
            </div>
          ))}
        </div>
        <div className={layout.chatInputWrap}>
          <input
            className={layout.input}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') sendMessage();
            }}
            placeholder="Type a message…"
          />
          <button
            className={layout.btn}
            onClick={sendMessage}>
            Send
          </button>
        </div>
      </aside>
    </div>
  );
}

