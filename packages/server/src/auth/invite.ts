import jwt from '@elysiajs/jwt';
import { db } from '@server/db/client';
import type { Cookie } from 'elysia';
import { t } from 'elysia';

const INVITE_TTL_SECONDS = 24 * 60 * 60;

const inviteTokenSchema = t.Object({
  roomId: t.String(),
  linkId: t.String(),
  type: t.Literal('invite'),
  exp: t.Optional(t.Number()),
});

export type InviteTokenPayload = typeof inviteTokenSchema.static;

type InviteCookies = { invite_token: Cookie<string | undefined> };

const invitePath = (roomId: string) => `/api/rooms/${roomId}`;

export abstract class InviteAuthentication {
  static token = jwt({
    name: 'inviteJWT',
    secret: process.env.INVITE_JWT_SECRET!,
    exp: `${INVITE_TTL_SECONDS}s`,
    schema: inviteTokenSchema,
  });

  static sign = async (payload: Omit<InviteTokenPayload, 'type'>): Promise<string> =>
    InviteAuthentication.token.decorator.inviteJWT.sign({ ...payload, type: 'invite' });

  static shareLinkToken(linkId: string) {
    const secret = process.env.INVITE_JWT_SECRET;
    if (!secret) throw new Error('INVITE_JWT_SECRET is not set');
    return new Bun.CryptoHasher('sha256', secret)
      .update(`share-link:${linkId}`)
      .digest('base64url');
  }

  static async authenticate(
    token: string | undefined,
    roomId: string,
  ): Promise<InviteTokenPayload | null> {
    if (!token) return null;
    const payload = await InviteAuthentication.token.decorator.inviteJWT.verify(token);
    if (!payload || payload.type !== 'invite' || payload.roomId !== roomId) return null;
    const isCurrentLink = db
      .query(`SELECT 1 FROM share_links WHERE id = $id AND room_id = $roomId`)
      .get({ $id: payload.linkId, $roomId: roomId });
    return isCurrentLink ? payload : null;
  }

  static setCookie = (roomId: string, cookie: InviteCookies, token: string, secure: boolean) => {
    cookie.invite_token.set({
      value: token,
      httpOnly: true,
      maxAge: INVITE_TTL_SECONDS,
      path: invitePath(roomId),
      sameSite: 'strict',
      secure,
    });
  };

  static clearCookie = (roomId: string, cookie: InviteCookies, secure: boolean) => {
    cookie.invite_token.set({
      value: '',
      maxAge: 0,
      httpOnly: true,
      path: invitePath(roomId),
      sameSite: 'strict',
      secure,
    });
  };
}
