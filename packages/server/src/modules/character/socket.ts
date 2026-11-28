import { type CharacterUpdate, WebsocketEvents } from '@fumblevtt/shared';
import { ackHandler } from '@server/socket-handler';
import { type AppSocket, playerAndAdminSocketIds } from '@server/socket-server';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { notifyCharactersChanged } from '.';
import { CharacterModel } from './model';
import { CharacterService } from './service';

const update = TypeCompiler.Compile(
  t.Object({
    id: t.String({ minLength: 1, maxLength: 64 }),
    patch: CharacterModel.data,
    name: t.Optional(t.String({ maxLength: 200 })),
  }),
);
const isUpdate = (input: unknown): input is CharacterUpdate => update.Check(input);

export function registerCharacterHandlers(socket: AppSocket): void {
  socket.on(
    WebsocketEvents.CHARACTER_UPDATE,
    ackHandler(socket, isUpdate, (input) => {
      const { roomId, userId } = socket.data.profile;
      const { ownerId, renamed } = CharacterService.save(roomId, input.id, userId, input);
      const others = playerAndAdminSocketIds(roomId, ownerId).filter((id) => id !== socket.id);
      if (others.length) {
        socket
          .to(others)
          .emit(WebsocketEvents.CHARACTER_UPDATE, { id: input.id, patch: input.patch });
      }
      if (renamed) notifyCharactersChanged(roomId, ownerId);
      return { ok: true as const };
    }),
  );
}
