import { Excalidraw, MainMenu } from '@excalidraw/excalidraw';
import { ExcalidrawElement, OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { ExcalidrawImperativeAPI, ExcalidrawProps, SceneData } from '@excalidraw/excalidraw/types';
import { makeStyles, shorthands } from '@fluentui/react-components';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Chat } from './Chat';
import { throttle } from './util';

const SERVER_URL = import.meta.env.VITE_SERVER_URL;

const colorForId = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return `hsl(${h} 50% 55%)`;
};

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
  container: { display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden' },
  board: { flex: 1, position: 'relative' }, // anchor overlay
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
});

/**
 * Compares the previous excalidraw elements with the set of current elements, and returns the
 * delta elements. Checks if an element was added, removed, moved, rotated, etc.
 * @param prev
 * @param next
 */
function diff(
  prev: { id: string; versionNonce: number }[],
  next: ExcalidrawElement[] | readonly OrderedExcalidrawElement[],
): ExcalidrawElement[] | OrderedExcalidrawElement[] {
  // Returns elements that were added, removed, or changed (moved, rotated, resized, etc.)
  const prevMap = new Map(prev.map(e => [e.id, e]));
  const nextMap = new Map(next.map(e => [e.id, e]));

  const delta: ExcalidrawElement[] | OrderedExcalidrawElement[] = [];

  // Find added or changed elements
  for (const nextEl of next) {
    const prevEl = prevMap.get(nextEl.id);
    if (!prevEl) {
      // Added
      delta.push(nextEl);
    } else {
      // Changed
      // Compare relevant properties (position, size, rotation, etc.)
      if (nextEl.versionNonce !== prevEl.versionNonce) {
        delta.push(nextEl);
      }
    }
  }

  // Find removed elements
  for (const prevEl of prev) {
    if (!nextMap.has(prevEl.id)) {
      delta.push(prevEl);
    }
  }

  return delta;
}

function hasChanges(
  prev: { id: string; versionNonce: number }[],
  next: ExcalidrawElement[] | readonly OrderedExcalidrawElement[],
): boolean {
  for (const nextEl of next) {
    const prevEl = prev.find(e => e.id === nextEl.id);
    if (prevEl == null) {
      return true;
    }

    if (nextEl.versionNonce !== prevEl.versionNonce) {
      return true;
    }
  }

  // Find removed elements
  for (const prevEl of prev) {
    if (!next.find(e => e.id === prevEl.id)) {
      return true;
    }
  }

  return false;
}

export default function App() {
  const roomId = useRoomId();
  const username = useUsername();
  const classes = useStyles();
  const [myId, setMyId] = useState<string>('');

  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [messages, setMessages] = useState<Array<{ id: string; username: string; message: string; ts: number }>>([]);

  const [userPointers, setUserPointers] = useState<
    Record<string, { id: string; username: string; x: number; y: number; ts: number }>
  >({});

  // connect socket
  useEffect(() => {
    const socket = io(SERVER_URL);
    setSocket(socket);
    socket.emit('join-room', { roomId, username });

    socket.on('connect', () => {
      setMyId(socket.id!);
    });

    socket.on('scene:init', snapshot => {
      api.current?.updateScene(snapshot);
    });

    socket.on('scene:update', (scene: SceneData) => {
      requestAnimationFrame(() => {
        prevElements.current = scene.elements.map(e => ({ id: e.id, versionNonce: e.versionNonce }));
        api.current?.updateScene({ ...scene, captureUpdate: 'NEVER' });
      });
    });

    socket.on(
      'scene:pointer',
      ({
        pointer,
        id,
        username,
        timestamp,
      }: {
        pointer: { x: number; y: number };
        id: string;
        username: string;
        timestamp: number;
      }) => {
        // schedule a light re-render (no state churn on every packet)
        setUserPointers(prev => ({
          ...prev,
          [username]: { id, username, x: pointer.x, y: pointer.y, timestamp },
        }));
      },
    );

    socket.on('chat:message', payload => {
      setMessages(prev => [...prev, payload]);
    });

    return () => {
      socket.disconnect();
    };
  }, [roomId, username]);

  const prevElements = useRef<{ id: string; versionNonce: number }[]>([]);
  const onChange = useCallback<ExcalidrawProps['onChange']>(
    (elements, appState, files) => {
      if (!socket) return;

      const changed = hasChanges(prevElements.current, elements);
      if (!changed) return;

      const scene = {
        elements: elements.filter(e => !e.isDeleted),
        // files,
      };
      socket.emit('scene:update', { roomId, scene });
      prevElements.current = scene.elements.map(e => ({ id: e.id, versionNonce: e.versionNonce }));
    },
    [socket, roomId],
  );

  const sendMessage = useCallback(
    (input: string) => {
      if (!socket || !input.trim()) return;
      socket.emit('chat:message', { roomId, username, message: input.trim() });
    },
    [socket, roomId, username],
  );

  const onPointer = useCallback(
    throttle<ExcalidrawProps['onPointerUpdate']>(
      payload => {
        if (!socket) return;
        if (payload.button === 'up' && payload.pointersMap.size > 0) return;
        socket.emit('scene:pointer', {
          pointer: {
            ...payload.pointer,
          },
          roomId,
          username,
        });
      },
      (1 / 60) * 1000,
    ),
    [api, socket],
  );

  return (
    <div className={classes.container}>
      <div className={classes.board}>
        <Excalidraw
          excalidrawAPI={_api => {
            api.current = _api;
          }}
          onChange={onChange}
          onPointerUpdate={onPointer}
          detectScroll={true}
          initialData={{
            elements: [],
            appState: { name: `Room: ${roomId}`, gridSize: 100, gridStep: 0, gridModeEnabled: true },
            scrollToContent: true,
          }}>
          <MainMenu>
            <MainMenu.DefaultItems.LoadScene />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.Export />
          </MainMenu>
        </Excalidraw>
        <div className={classes.overlay}>
          {Object.values(userPointers)
            .filter(p => p.id !== myId)
            .map(p => {
              return (
                <div
                  key={p.id}
                  className={classes.pointer}
                  style={{ left: p.x, top: p.y }}>
                  <div
                    className={classes.dot}
                    style={{ background: colorForId(p.id) }}
                  />
                  <div
                    className={classes.label}
                    style={{ borderColor: colorForId(p.id) }}>
                    {p.username}
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      <Chat
        messages={messages}
        sendMessage={sendMessage}
      />
    </div>
  );
}

