import { AccountAuthMiddleware } from '@server/middleware';
import Elysia from 'elysia';
import { RoomService } from '../room/service';

export const AdminController = new Elysia()
  .use(AccountAuthMiddleware)
  .get('/admin/rooms', ({ profile }) => RoomService.listAll(profile.userId), {
    requireAdmin: true,
  });
