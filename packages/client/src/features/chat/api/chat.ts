import { playerClient } from '@client/api/clients/player';
import { mutationKeys } from '@client/api/mutationKeys';
import { queryKeys } from '@client/api/queryKeys';
import { apiError, responseData } from '@client/api/response';
import { useRoomSocket } from '@client/api/socket/RoomSocketProvider';
import { queryClient } from '@client/lib/queryClient';
import { useRollModeStore } from '@client/stores/rollMode';
import type { ChatMessage } from '@fumblevtt/sdk';
import { WebsocketEvents } from '@fumblevtt/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import i18n from '@client/lib/i18n';
import { useEffect } from 'react';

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
    socket.on(WebsocketEvents.CHAT_MESSAGE, onMessage);
    socket.on(WebsocketEvents.CHAT_DELETED, onDeleted);
    return () => {
      socket.off(WebsocketEvents.CHAT_MESSAGE, onMessage);
      socket.off(WebsocketEvents.CHAT_DELETED, onDeleted);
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
