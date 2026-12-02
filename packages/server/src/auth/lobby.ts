import { timingSafeEqual } from 'node:crypto';

const LOBBY_TICKET_TTL_MS = 60 * 1000;

const signature = (roomId: string, expiresAt: number) => {
  const secret = process.env.INVITE_JWT_SECRET;
  if (!secret) throw new Error('INVITE_JWT_SECRET is not set');
  return new Bun.CryptoHasher('sha256', secret)
    .update(`lobby:${roomId}:${expiresAt}`)
    .digest('base64url');
};

export abstract class LobbyTicket {
  static issue(roomId: string, now = Date.now()) {
    const expiresAt = now + LOBBY_TICKET_TTL_MS;
    return `${expiresAt}.${signature(roomId, expiresAt)}`;
  }

  static verify(ticket: string, roomId: string, now = Date.now()) {
    const [expiry, given] = ticket.split('.');
    const expiresAt = Number(expiry);
    if (!given || !Number.isSafeInteger(expiresAt) || expiresAt < now) return false;
    const expected = Buffer.from(signature(roomId, expiresAt));
    const actual = Buffer.from(given);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
