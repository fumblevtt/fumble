import type { ChatMessage, RollRequest } from '@fumblevtt/sdk';
import { type ChatSendInput, WebsocketEvents } from '@fumblevtt/shared';
import { ackHandler } from '@server/socket-handler';
import { type AppSocket, playerAndAdminSocketIds, type SocketServer } from '@server/socket-server';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { ChatService } from './service';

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

export function registerChatHandlers(server: SocketServer, socket: AppSocket): void {
  const { profile } = socket.data;
  const post = <M extends ChatMessage>(message: M): M => {
    if (!message.whisper) {
      server.to(profile.roomId).emit(WebsocketEvents.CHAT_MESSAGE, message);
      return message;
    }
    const ids = playerAndAdminSocketIds(profile.roomId, profile.userId);
    if (ids.length) server.to(ids).emit(WebsocketEvents.CHAT_MESSAGE, message);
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
