import type { FileActions, LayeredBinaryFileData } from '@fumblevtt/shared';
import { WebsocketEvents } from '@fumblevtt/shared';
import { ResourceNotFoundError, SocketNotReadyError, UnauthorizedError } from '@server/exceptions';
import { socketServerRef } from '@server/socket';
import { RoomStore } from '@server/store/rooms';
import { SocketStore } from '@server/store/socket';
import { PlayerService } from '../player/service';
import type { FileModel } from './model';

function findSender({ roomId, userId }: { roomId: string; userId: string }, socketId?: string) {
  if (!socketId) return undefined;
  return SocketStore.getSockets({ roomId, userId }).find((socket) => socket.id === socketId);
}

async function applyFileAction(
  roomId: string,
  userId: string,
  action: FileActions,
  socketId?: string,
) {
  const user = PlayerService.get({ userId, roomId });
  if (!user) throw new UnauthorizedError();
  const sender = findSender({ roomId, userId }, socketId);
  // The tab that sent the file may show another scene than the user's last one.
  const sceneId = sender?.data.sceneId ?? user.sceneId;
  if (!sceneId) throw new ResourceNotFoundError();

  const server = socketServerRef.current;
  if (!server) throw new SocketNotReadyError();

  await RoomStore.loadScene({ roomId, sceneId });
  RoomStore.processFileAction(roomId, sceneId, action);
  await RoomStore.persistScene({ roomId, sceneId });

  server
    .to(sceneId)
    .except(sender?.id ?? [])
    .emit(WebsocketEvents.FILES, action);
}

export abstract class FileService {
  static addFile(
    roomId: string,
    userId: string,
    body: typeof FileModel.fileInputModel.static,
    socketId?: string,
  ) {
    // Excalidraw looks a file up by the id inside it.
    const file = {
      ...body.file,
      id: body.id,
      created: body.file.created ?? Date.now(),
    } as LayeredBinaryFileData;
    return applyFileAction(roomId, userId, ['create', body.id, file], socketId);
  }

  static removeFile(roomId: string, userId: string, fileId: string, socketId?: string) {
    return applyFileAction(roomId, userId, ['delete', fileId], socketId);
  }
}
