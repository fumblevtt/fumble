import type { ChatMessage, RollRequest } from '@fumblevtt/sdk';
import { type ChatSendInput, isRoomAdmin, WebsocketEvents } from '@fumblevtt/shared';
import { ackHandler } from '@server/socket-handler';
import { type AppSocket, roomSocketIds, type SocketServer } from '@server/socket-server';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { canSee, ChatService } from './service';

const characterId = t.Optional(t.String({ minLength: 1, maxLength: 64 }));
const whisper = t.Optional(t.Boolean());
const chat = TypeCompiler.Compile(
  t.Object({ text: t.String({ maxLength: 2000 }), characterId, whisper }),
);
const roll = TypeCompiler.Compile(
  t.Object({
    formula: t.String({ minLength: 1, maxLength: 256 }),
    label: t.String({ maxLength: 200 }),
    characterId,
    data: t.Optional(t.Record(t.String(), t.Unknown())),
    whisper,
  }),
);
const isChat = (input: unknown): input is ChatSendInput => chat.Check(input);
const isRoll = (input: unknown): input is RollRequest => roll.Check(input);

export function emitChat(
  server: SocketServer,
  roomId: string,
  event: WebsocketEvents.CHAT_MESSAGE | WebsocketEvents.CHAT_UPDATED,
  message: ChatMessage,
): void {
  if (!message.whisper && !message.recipients) {
    server.to(roomId).emit(event, message);
    return;
  }
  const ids = roomSocketIds(roomId, (userId, role) =>
    canSee(message, { roomId, userId, isAdmin: isRoomAdmin(role) }),
  );
  if (ids.length) server.to(ids).emit(event, message);
}

export function registerChatHandlers(server: SocketServer, socket: AppSocket): void {
  const { profile } = socket.data;
  const post = <M extends ChatMessage>(message: M): M => {
    emitChat(server, profile.roomId, WebsocketEvents.CHAT_MESSAGE, message);
    return message;
  };

  socket.on(
    WebsocketEvents.CHAT_SEND,
    ackHandler(socket, isChat, (input) => post(ChatService.send(profile, input))),
  );
  socket.on(
    WebsocketEvents.ROLL,
    ackHandler(socket, isRoll, (request) => post(ChatService.roll(profile, request))),
  );
}
