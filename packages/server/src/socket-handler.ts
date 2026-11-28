import type { SocketError } from '@fumblevtt/shared';
import { getCurrentRole } from '@server/auth/role';
import { Sessions } from '@server/auth/session';
import type { AppSocket } from './socket-server';

/** The exceptions in @server/exceptions, whose messages are meant for clients. */
const isClientError = (error: unknown): error is Error & { status: number } =>
  error instanceof Error &&
  'status' in error &&
  typeof error.status === 'number' &&
  error.status < 500;

function isCurrentSocket(socket: AppSocket): boolean {
  const { profile } = socket.data;
  const active = Sessions.isActive(profile.sid, {
    kind: 'player',
    subjectId: profile.userId,
    roomId: profile.roomId,
  });
  if (active && getCurrentRole(profile)) return true;
  socket.disconnect(true);
  return false;
}

/** Errors never escape: socket.io would crash the process. */
export function ackHandler<I, R>(
  socket: AppSocket,
  isValid: (input: unknown) => input is I,
  run: (input: I) => R | Promise<R>,
) {
  return (input: unknown, ack?: (result: R | SocketError) => void): void => {
    void (async () => {
      try {
        if (!isCurrentSocket(socket)) return ack?.({ error: 'Your session has ended' });
        if (!isValid(input)) return ack?.({ error: 'Invalid request' });
        ack?.(await run(input));
      } catch (error) {
        if (isClientError(error)) return ack?.({ error: error.message });
        console.error('Socket handler failed', error);
        ack?.({ error: 'Something went wrong' });
      }
    })();
  };
}
