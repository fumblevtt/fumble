export interface SceneUsers {
  users: Record<string, string>;
}
export interface RoomState {
  users: Record<string, string>;
  scenes: Record<string, SceneUsers>;
}

let state: Record<string, RoomState> = {};

export function _clearRoomStateForTesting(): void {
  state = {};
}

function ensureRoom(roomId: string) {
  state[roomId] ??= { users: {}, scenes: {} };
  return state[roomId];
}

function ensureScene(roomId: string, sceneId: string) {
  const room = ensureRoom(roomId);
  room.scenes[sceneId] ??= { users: {} };
  return room.scenes[sceneId];
}

export abstract class RoomStore {
  static getRoom(roomId: string) {
    return ensureRoom(roomId);
  }

  static joinRoom({
    roomId,
    socketId,
    userId,
  }: {
    roomId: string;
    socketId: string;
    userId: string;
  }) {
    ensureRoom(roomId).users[socketId] = userId;
  }

  static leaveRoom({ roomId, socketId }: { roomId: string; socketId: string }) {
    delete ensureRoom(roomId).users[socketId];
  }

  static joinScene({
    roomId,
    sceneId,
    socketId,
    userId,
  }: {
    roomId: string;
    sceneId: string;
    socketId: string;
    userId: string;
  }) {
    ensureScene(roomId, sceneId).users[socketId] = userId;
  }

  static leaveScene({
    roomId,
    sceneId,
    socketId,
  }: {
    roomId: string;
    sceneId: string;
    socketId: string;
  }) {
    delete ensureScene(roomId, sceneId).users[socketId];
  }

  static isUserOnline({ roomId, userId }: { roomId: string; userId: string }): boolean {
    const room = state[roomId];
    return room != null && Object.values(room.users).some((id) => id === userId);
  }
}
