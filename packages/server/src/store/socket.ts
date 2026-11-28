import type { AppSocket } from '@server/socket-server';

type UserKey = { userId: string; roomId: string };

export abstract class SocketStore {
  public static sockets: Record<string, Record<string, Set<AppSocket>>> = {};

  static addSocket({ userId, roomId }: UserKey, socket: AppSocket) {
    const room = (this.sockets[roomId] ??= {});
    (room[userId] ??= new Set()).add(socket);
  }

  static removeSocket({ userId, roomId }: UserKey, socket: AppSocket) {
    const sockets = this.sockets[roomId]?.[userId];
    if (!sockets) return true;
    sockets.delete(socket);
    if (sockets.size > 0) return false;
    delete this.sockets[roomId]?.[userId];
    return true;
  }

  static getSockets({ userId, roomId }: UserKey): AppSocket[] {
    return [...(this.sockets[roomId]?.[userId] ?? [])];
  }

  static getRoomSockets(roomId: string): AppSocket[] {
    return Object.values(this.sockets[roomId] ?? {}).flatMap((sockets) => [...sockets]);
  }

  static isInScene({ userId, roomId, sceneId }: UserKey & { sceneId: string }) {
    return this.getSockets({ userId, roomId }).some((socket) => socket.data.sceneId === sceneId);
  }

  static getPointers({ roomId, sceneId }: { roomId: string; sceneId: string }) {
    return Object.entries(this.sockets[roomId] ?? {}).flatMap(([userId, sockets]) =>
      [...sockets].flatMap(({ data }) =>
        data.sceneId === sceneId && data.pointer
          ? [[userId, ...data.pointer] as [string, number, number]]
          : [],
      ),
    );
  }

  static disconnect(key: UserKey) {
    for (const socket of this.getSockets(key)) socket.disconnect();
  }
}
