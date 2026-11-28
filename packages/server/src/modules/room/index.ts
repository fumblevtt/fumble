import { isRoomAdmin, type LayeredElement, RolePermission } from '@fumblevtt/shared';
import { InviteAuthentication, PlayerAuthentication } from '@server/auth';
import { Sessions } from '@server/auth/session';
import { ResourceNotFoundError, UnauthorizedError } from '@server/exceptions';
import { AccountAuthMiddleware, InviteMiddleware, PlayerAuthMiddleware } from '@server/middleware';
import { elementViewer } from '@server/socket-server';
import { projectElementAction } from '@server/socket-elements';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import { signInLimiter } from '@server/utils/rateLimit';
import { isSecureRequest } from '@server/utils/request';
import Elysia, { t } from 'elysia';
import { PlayerService } from '../player/service';
import { RoomModel } from './model';
import { RoomService } from './service';
import { SceneService } from '../scene/service';

export * from './model';
export * from './service';

// Players have no account, so their links are attributed to the room's creator.
function roomCreator(roomId: string) {
  const room = RoomService.getEntity(roomId);
  if (!room) throw new ResourceNotFoundError();
  return room.created_by;
}

export const RoomsController = new Elysia()
  .use(AccountAuthMiddleware)
  .use(PlayerAuthMiddleware)
  .use(InviteMiddleware)
  .post(
    '/s/:token',
    async ({ params, profile, cookie, request }) => {
      const { roomId, linkId } = await RoomService.acceptInvite(params.token, profile?.userId);

      const token = await InviteAuthentication.sign({ roomId, linkId });
      InviteAuthentication.setCookie(roomId, cookie, token, isSecureRequest(request));

      return roomId;
    },
    {
      isMaybeAccountAuthenticated: true,
      cookie: t.Cookie({
        invite_token: t.Optional(t.String()),
      }),
    },
  )
  .get(
    '/rooms/:id/invite',
    ({ params }) => RoomService.getInviteLink(params.id, roomCreator(params.id)),
    { isPlayerGamemaster: true },
  )
  .post(
    '/rooms/:id/invite',
    ({ params }) => RoomService.resetInviteLink(params.id, roomCreator(params.id)),
    { isPlayerGamemaster: true },
  )
  .patch(
    '/rooms/:id',
    async ({ params: { id }, body, status }) => {
      await RoomService.updateFromRoom(id, body);
      return status(204);
    },
    { requirePermission: RolePermission.ManageUsers, body: RoomModel.roomInputModel },
  )
  .delete(
    '/rooms/:id/image',
    async ({ params: { id }, status }) => {
      await RoomService.removeImageFromRoom(id);
      return status(204);
    },
    { requirePermission: RolePermission.ManageUsers },
  )
  .get('/rooms/:id', ({ params }) => RoomService.getJoinInfo(params.id), {
    isRoomAccessible: true,
    response: RoomModel.model,
  })
  .get(
    '/rooms/:id/state',
    async ({ params: { id }, profile, query }) => {
      const user = PlayerService.get(profile);
      if (!user) throw new ResourceNotFoundError();
      const sceneId = (isRoomAdmin(user.permission) && query.sceneId) || user.sceneId;
      if (!sceneId) throw new ResourceNotFoundError();

      const scene = SceneService.getEntityById({ sceneId, roomId: id });
      if (!scene) throw new ResourceNotFoundError('Scene not found');

      // From memory: the file may lack unsaved changes.
      const sceneData = await RoomStore.getSceneContent({ roomId: id, sceneId: scene.id });
      const viewer = elementViewer(profile);
      return {
        files: sceneData.files,
        elements: sceneData.elements.flatMap((el: LayeredElement) => {
          const action = projectElementAction(['create', el.id, el], undefined, el, viewer);
          return action?.[0] === 'create' ? [action[2]] : [];
        }),
        sceneId: scene.id,
        settings: sceneData.appState,
      };
    },
    {
      isPlayerAuthenticated: true,
      query: t.Object({ sceneId: t.Optional(t.String({ maxLength: 64 })) }),
    },
  )
  .post(
    '/rooms/:id/refreshToken',
    async ({ status, params, cookie, request }) => {
      const payload = await PlayerAuthentication.authenticateRefresh(
        cookie.player_refresh_token.value,
      );
      const user =
        payload && payload.roomId === params.id
          ? PlayerService.get({ userId: payload.userId, roomId: payload.roomId })
          : null;
      if (!payload || !user) {
        PlayerAuthentication.clearCookies(params.id, cookie, isSecureRequest(request));
        throw new UnauthorizedError();
      }

      const session = await PlayerAuthentication.createSession(
        { userId: user.id, name: user.name, role: user.permission, roomId: user.roomId },
        payload.sid,
      );

      PlayerAuthentication.setCookies(params.id, cookie, session, isSecureRequest(request));
      return status(204);
    },
    {
      cookie: t.Cookie({
        player_refresh_token: t.Optional(t.String()),
      }),
    },
  )
  .post(
    '/rooms/:id/logout',
    async ({ status, profile, params, cookie, request }) => {
      Sessions.end(profile.sid);
      PlayerAuthentication.clearCookies(params.id, cookie, isSecureRequest(request));
      SocketStore.disconnect(profile);
      return status(204);
    },
    {
      isPlayerAuthenticated: true,
      cookie: t.Cookie({
        player_refresh_token: t.Optional(t.String()),
      }),
    },
  )
  .post(
    '/rooms/:id/join',
    async ({ status, params, body, cookie, request }) => {
      const attempts = `player:${params.id}:${body.id}`;
      if (signInLimiter.isBlocked(attempts)) {
        return status(429, 'Too many sign-in attempts');
      }

      if (RoomStore.isUserOnline({ roomId: params.id, userId: body.id })) throw status(409);

      const user = await PlayerService.login({
        roomId: params.id,
        userId: body.id,
        password: body.password,
      }).catch((error: unknown) => {
        if (error instanceof UnauthorizedError) signInLimiter.fail(attempts);
        throw error;
      });
      signInLimiter.succeed(attempts);

      const session = await PlayerAuthentication.createSession({
        userId: user.id,
        name: user.name,
        role: user.permission,
        roomId: user.roomId,
      });

      PlayerAuthentication.setCookies(params.id, cookie, session, isSecureRequest(request));
      return status(204);
    },
    {
      isRoomAccessible: true,
      body: t.Object({
        id: t.String({ maxLength: 64 }),
        password: t.Optional(t.String()),
      }),
      cookie: t.Cookie({
        player_refresh_token: t.Optional(t.String()),
      }),
    },
  );
