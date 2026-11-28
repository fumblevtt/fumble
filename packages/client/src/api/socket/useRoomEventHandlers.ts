import { WebsocketEvents, type EmitEventMap, type ListenEventMap } from '@fumblevtt/shared';
import { queryClient } from '@client/lib/queryClient';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';
import { queryKeys } from '../queryKeys';
import { roomUsersQueryOptions } from '../room/useRoomUsers';

export function useRoomEventHandlers(
  id: string,
  socket: Socket<EmitEventMap, ListenEventMap> | null,
) {
  useEffect(() => {
    if (!socket) return;

    const updateUserOnlineStatus = (userId: string, isOnline: boolean) => {
      queryClient.setQueryData(roomUsersQueryOptions(id).queryKey, (prev = []) => {
        const index = prev.findIndex((u) => u.id === userId);
        if (index === -1) return prev;
        return prev.with(index, { ...prev[index], isOnline });
      });
    };

    const onJoin = (userId: string) => updateUserOnlineStatus(userId, true);
    const onLeave = (userId: string) => updateUserOnlineStatus(userId, false);
    // Cancels a fetch still in flight, as it may have read the tree before the change.
    const refresh = (queryKey: readonly unknown[]) =>
      void queryClient.invalidateQueries({ queryKey });
    const onScenesUpdate = () => refresh(queryKeys.room(id).scenes);
    const onTokensUpdate = () => refresh(queryKeys.room(id).tokens);
    const onAudioLibraryUpdate = () => refresh(queryKeys.room(id).audio);
    const onNotesUpdate = () => refresh(queryKeys.room(id).notes);
    const onCharactersUpdate = () => refresh(queryKeys.room(id).characters);
    // Characters of a removed module are disabled, those of an added one enabled.
    const onModulesUpdate = () => {
      refresh(queryKeys.room(id).modules);
      refresh(queryKeys.room(id).characters);
    };

    socket.on(WebsocketEvents.ROOM_JOIN, onJoin);
    socket.on(WebsocketEvents.ROOM_LEAVE, onLeave);
    socket.on(WebsocketEvents.SCENES_UPDATE, onScenesUpdate);
    socket.on(WebsocketEvents.TOKENS_UPDATE, onTokensUpdate);
    socket.on(WebsocketEvents.AUDIO_LIBRARY_UPDATE, onAudioLibraryUpdate);
    socket.on(WebsocketEvents.NOTES_UPDATE, onNotesUpdate);
    socket.on(WebsocketEvents.CHARACTERS_UPDATE, onCharactersUpdate);
    socket.on(WebsocketEvents.MODULES_UPDATE, onModulesUpdate);

    return () => {
      socket.off(WebsocketEvents.ROOM_JOIN, onJoin);
      socket.off(WebsocketEvents.ROOM_LEAVE, onLeave);
      socket.off(WebsocketEvents.SCENES_UPDATE, onScenesUpdate);
      socket.off(WebsocketEvents.TOKENS_UPDATE, onTokensUpdate);
      socket.off(WebsocketEvents.AUDIO_LIBRARY_UPDATE, onAudioLibraryUpdate);
      socket.off(WebsocketEvents.NOTES_UPDATE, onNotesUpdate);
      socket.off(WebsocketEvents.CHARACTERS_UPDATE, onCharactersUpdate);
      socket.off(WebsocketEvents.MODULES_UPDATE, onModulesUpdate);
    };
  }, [id, socket]);
}
