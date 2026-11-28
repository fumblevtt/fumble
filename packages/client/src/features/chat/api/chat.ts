import { playerClient } from '@client/api/clients/player';
import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { apiError, responseData } from '@client/api/response';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { queryClient } from '@client/lib/queryClient';
import { useRollModeStore } from '@client/stores/rollMode';
import type { ChatMessage, TextMessage } from '@fumblevtt/sdk';
import { WebsocketEvents } from '@fumblevtt/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import i18n from '@client/lib/i18n';
import { useEffect } from 'react';
import { create } from 'zustand';

/** Messages only this client shows, like /help, and the message being edited. */
export const useLocalChat = create<{
  messages: TextMessage[];
  editing: TextMessage | null;
  add: (message: TextMessage) => void;
  remove: (messageId: string) => void;
  setEditing: (message: TextMessage | null) => void;
}>()((set) => ({
  messages: [],
  editing: null,
  add: (message) => set((state) => ({ messages: [...state.messages, message] })),
  remove: (messageId) =>
    set((state) => ({ messages: state.messages.filter((message) => message.id !== messageId) })),
  setEditing: (editing) => set({ editing }),
}));

export const isLocal = (message: ChatMessage) => message.id.startsWith('local:');

export const isOwnText = (message: ChatMessage, playerId: string | undefined) =>
  !isLocal(message) && message.kind === 'text' && message.playerId === playerId;

const replace = (roomId: string, message: ChatMessage) =>
  queryClient.setQueryData<ChatMessage[]>(queryKeys.room(roomId).chat, (messages = []) =>
    messages.map((existing) => (existing.id === message.id ? message : existing)),
  );

export function useChat(roomId: string) {
  const { socket } = useRoomSocket();

  useEffect(() => {
    const queryKey = queryKeys.room(roomId).chat;
    const onMessage = (message: ChatMessage) =>
      queryClient.setQueryData<ChatMessage[]>(queryKey, (messages = []) =>
        messages.some((existing) => existing.id === message.id) ? messages : [...messages, message],
      );
    const onDeleted = (messageId: string | null) =>
      queryClient.setQueryData<ChatMessage[]>(queryKey, (messages = []) =>
        messageId === null ? [] : messages.filter((message) => message.id !== messageId),
      );
    const onUpdated = (message: ChatMessage) => replace(roomId, message);
    socket.on(WebsocketEvents.CHAT_MESSAGE, onMessage);
    socket.on(WebsocketEvents.CHAT_DELETED, onDeleted);
    socket.on(WebsocketEvents.CHAT_UPDATED, onUpdated);
    return () => {
      socket.off(WebsocketEvents.CHAT_MESSAGE, onMessage);
      socket.off(WebsocketEvents.CHAT_DELETED, onDeleted);
      socket.off(WebsocketEvents.CHAT_UPDATED, onUpdated);
    };
  }, [socket, roomId]);

  return useQuery({
    queryKey: queryKeys.room(roomId).chat,
    queryFn: async (): Promise<ChatMessage[]> =>
      responseData(await playerClient.rooms({ id: roomId }).chat.get()),
  });
}

export function useSendMessage() {
  const { socket } = useRoomSocket();
  return useMutation({
    mutationFn: (text: string) =>
      new Promise<ChatMessage>((resolve, reject) => {
        const { whisper } = useRollModeStore.getState();
        socket
          .timeout(10_000)
          .emit(WebsocketEvents.CHAT_SEND, { text, whisper }, (timeout, result) => {
            if (timeout) reject(new Error(i18n.t('chat.errors.noAnswer')));
            else if ('error' in result) reject(new Error(result.error));
            else resolve(result);
          });
      }),
  });
}

export function useEditMessage(roomId: string) {
  return useMutation({
    mutationKey: mutationKeys.room(roomId).chat.edit,
    mutationFn: async ({ messageId, text }: { messageId: string; text: string }) =>
      responseData(await playerClient.rooms({ id: roomId }).chat({ messageId }).patch({ text })),
    onSuccess: (message) => replace(roomId, message),
  });
}

export function useChatDeletion(roomId: string) {
  const keys = mutationKeys.room(roomId).chat;
  const chat = () => playerClient.rooms({ id: roomId }).chat;
  const remove = useMutation({
    mutationKey: keys.delete,
    mutationFn: async (messageId: string) => {
      const { error } = await chat()({ messageId }).delete();
      if (error) throw apiError(error);
    },
  });
  const clear = useMutation({
    mutationKey: keys.clear,
    mutationFn: async () => {
      const { error } = await chat().delete();
      if (error) throw apiError(error);
    },
  });
  return { remove, clear };
}
