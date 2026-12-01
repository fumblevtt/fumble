import type { AppSocket } from '@server/socket-server';
import type { ScenePresence } from '@fumblevtt/shared';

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

  static presence(key: UserKey): ScenePresence {
    const sockets = this.getSockets(key).filter((socket) => socket.data.sceneId);
    const focused = sockets.toSorted(
      (a, b) => (b.data.focusedAt ?? 0) - (a.data.focusedAt ?? 0),
    )[0];
    return {
      userId: key.userId,
      sceneIds: [...new Set(sockets.flatMap((socket) => socket.data.sceneId ?? []))],
      focusedSceneId: focused?.data.sceneId ?? null,
    };
  }

  static disconnect(key: UserKey) {
    for (const socket of this.getSockets(key)) socket.disconnect();
  }
}
