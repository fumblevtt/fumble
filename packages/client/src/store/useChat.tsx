import React from 'react';
import { createStore, useStore } from 'zustand';
import { useSocketStore } from './useSocket';

export interface ChatMessage {
  id: string;
  username: string;
  message: string;
  timestamp: number;
}

interface ChatProps {
  messages: ChatMessage[];
}

interface ChatState extends ChatProps {
  addMessage: (message: ChatMessage) => void;
  deleteMessage: (index: number) => void;
  sendMessage?: (input: string) => void;
}

export const createChatStore = (initProps?: Partial<ChatProps>) => {
  const DEFAULT_PROPS: ChatProps = {
    messages: [],
  };
  return createStore<ChatState>()(set => ({
    ...DEFAULT_PROPS,
    ...initProps,
    addMessage: message => set(state => ({ messages: [...state.messages, message] })),
    deleteMessage: index =>
      set(state => {
        const messages = [...state.messages];
        messages.splice(index, 1);
        return { messages };
      }),
    sendMessage: input => {
      console.log(input);
      const { socket } = useSocketStore.getState();
      console.log(socket);
      // socket.emit('chat:message', { roomId, username, message: input.trim() });
    },
  }));
};

const ChatStoreContext = React.createContext<ReturnType<typeof createChatStore> | null>(null);

export function ChatStoreProvider(props: { children: React.ReactNode; store: ReturnType<typeof createChatStore> }) {
  const [store] = React.useState(() => props.store);
  return <ChatStoreContext.Provider value={store}>{props.children}</ChatStoreContext.Provider>;
}

// Custom hook to use the store in components
export function useChatStore() {
  const store = React.useContext(ChatStoreContext);
  if (!store) throw new Error('useChatStore must be used within a ChatStoreProvider');
  return useStore(store);
}

