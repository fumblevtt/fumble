import { isRoomAdmin, WebsocketEvents } from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { PlayerAuthMiddleware } from '@server/middleware';
import { socketServerRef } from '@server/socket-server';
import Elysia, { t } from 'elysia';
import { ChatService } from './service';

const deleted = (roomId: string, messageId: string | null) =>
  socketServerRef.current?.to(roomId).emit(WebsocketEvents.CHAT_DELETED, messageId);

export const ChatController = new Elysia({ prefix: '/rooms/:id/chat' })
  .use(PlayerAuthMiddleware)
  .get(
    '/',
    ({ profile }) =>
      ChatService.list({
        roomId: profile.roomId,
        userId: profile.userId,
        isAdmin: isRoomAdmin(getCurrentRole(profile)),
      }),
    { isPlayerAuthenticated: true },
  )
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
      ChatService.delete(profile.roomId, params.messageId);
      deleted(profile.roomId, params.messageId);
      return status(204);
    },
    {
      isPlayerAdmin: true,
      params: t.Object({ id: t.String(), messageId: t.String({ minLength: 1, maxLength: 64 }) }),
    },
  );
