import { isRoomAdmin, WebsocketEvents } from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { PlayerAuthMiddleware } from '@server/middleware';
import { socketServerRef } from '@server/socket-server';
import Elysia, { t } from 'elysia';
import { ChatService } from './service';
import { emitChat } from './socket';

const deleted = (roomId: string, messageId: string | null) =>
  socketServerRef.current?.to(roomId).emit(WebsocketEvents.CHAT_DELETED, messageId);

const viewerOf = (profile: { roomId: string; userId: string }) => ({
  roomId: profile.roomId,
  userId: profile.userId,
  isAdmin: isRoomAdmin(getCurrentRole(profile)),
});
const messageParams = t.Object({
  id: t.String(),
  messageId: t.String({ minLength: 1, maxLength: 64 }),
});

export const ChatController = new Elysia({ prefix: '/rooms/:id/chat' })
  .use(PlayerAuthMiddleware)
  .get('/', ({ profile }) => ChatService.list(viewerOf(profile)), { isPlayerAuthenticated: true })
  .delete(
    '/',
    ({ profile, status }) => {
      ChatService.clear(profile.roomId);
      deleted(profile.roomId, null);
      return status(204);
    },
    { isPlayerAdmin: true },
  )
  .delete(
    '/:messageId',
    ({ params, profile, status }) => {
      ChatService.delete(viewerOf(profile), params.messageId);
      deleted(profile.roomId, params.messageId);
      return status(204);
    },
    { isPlayerAuthenticated: true, params: messageParams },
  )
  .patch(
    '/:messageId',
    ({ params, profile, body }) => {
      const message = ChatService.edit(viewerOf(profile), params.messageId, body.text);
      const server = socketServerRef.current;
      if (server) emitChat(server, profile.roomId, WebsocketEvents.CHAT_UPDATED, message);
      return message;
    },
    {
      isPlayerAuthenticated: true,
      params: messageParams,
      body: t.Object({ text: t.String({ minLength: 1, maxLength: 2000 }) }),
    },
  );
