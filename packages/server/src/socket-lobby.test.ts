import type { EmitEventMap, ListenEventMap } from '@fumblevtt/shared';
import { WebsocketEvents } from '@fumblevtt/shared';
import { LobbyTicket } from '@server/auth/lobby';
import { registerSocketHandlers, socketServerRef } from '@server/socket';
import { disconnectLobby, LOBBY_NAMESPACE, notifyLobby } from '@server/socket-server';
import { createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';

const db = getTestDatabase();

describe('lobby socket', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server<ListenEventMap, EmitEventMap>;
  let roomId: string;
  let url: string;
  const clients: Socket[] = [];

  const connect = (auth: object) => {
    const socket = ioClient(url, { auth, transports: ['websocket'], reconnection: false });
    clients.push(socket);
    return socket;
  };

  const outcome = (socket: Socket) =>
    new Promise<'connected' | 'refused'>((resolve) => {
      socket.once('connect', () => resolve('connected'));
      socket.once('connect_error', () => resolve('refused'));
    });

  beforeEach(async () => {
    roomId = createRoomFixture(db).roomId;
    httpServer = createServer();
    io = new Server<ListenEventMap, EmitEventMap>(httpServer);
    registerSocketHandlers(io);
    socketServerRef.current = io;
    await new Promise<void>((resolve) => httpServer.listen(0, () => resolve()));
    const { port } = httpServer.address() as { port: number };
    url = `http://localhost:${port}${LOBBY_NAMESPACE}`;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) client.disconnect();
    await io.close();
    socketServerRef.current = null;
  });

  test('refuses a connection without a ticket', async () => {
    expect(await outcome(connect({ roomId }))).toBe('refused');
  });

  test('refuses a forged, expired or foreign ticket', async () => {
    const otherRoom = createRoomFixture(db).roomId;
    const tickets = [
      `${Date.now() + 60_000}.forged`,
      LobbyTicket.issue(roomId, Date.now() - 120_000),
      LobbyTicket.issue(otherRoom),
    ];
    for (const ticket of tickets) {
      expect(await outcome(connect({ roomId, ticket }))).toBe('refused');
    }
  });

  test('tells a connected join page when the players change', async () => {
    const socket = connect({ roomId, ticket: LobbyTicket.issue(roomId) });
    expect(await outcome(socket)).toBe('connected');
    const updated = new Promise<void>((resolve) =>
      socket.once(WebsocketEvents.LOBBY_UPDATE, () => resolve()),
    );
    notifyLobby(roomId);
    await updated;
  });

  test('disconnects join pages when the invite link is reset', async () => {
    const socket = connect({ roomId, ticket: LobbyTicket.issue(roomId) });
    expect(await outcome(socket)).toBe('connected');
    const disconnected = new Promise<string>((resolve) => socket.once('disconnect', resolve));
    disconnectLobby(roomId);
    expect(await disconnected).toBe('io server disconnect');
  });
});
