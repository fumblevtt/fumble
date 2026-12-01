import { WebsocketEvents } from '@fumblevtt/shared';
import { PlayerAuthMiddleware } from '@server/middleware';
import {
  playerAndAdminSocketIds,
  resendCharacterLinks,
  socketServerRef,
} from '@server/socket-server';
import Elysia, { t } from 'elysia';
import { CharacterModel } from './model';
import { CharacterService } from './service';

export * from './model';
export * from './service';

export function notifyCharactersChanged(roomId: string, ownerId: string): void {
  const ids = playerAndAdminSocketIds(roomId, ownerId);
  if (ids.length) socketServerRef.current?.to(ids).emit(WebsocketEvents.CHARACTERS_UPDATE);
}

export const CharactersController = new Elysia({ prefix: '/rooms/:id/characters' })
  .use(PlayerAuthMiddleware)
  .get('/', ({ profile }) => CharacterService.listTrees(profile.roomId, profile.userId), {
    isPlayerAuthenticated: true,
    response: t.Array(CharacterModel.treeModel),
  })
  .post(
    '/',
    ({ body, profile }) => {
      const { ownerId, entry } = CharacterService.create(profile.roomId, profile.userId, body);
      notifyCharactersChanged(profile.roomId, ownerId);
      return entry;
    },
    {
      isPlayerAuthenticated: true,
      body: CharacterModel.createModel,
      response: CharacterModel.treeEntry,
    },
  )
  .post(
    '/rename',
    ({ body, profile }) => {
      const { ownerId, entry } = CharacterService.rename(profile.roomId, profile.userId, body);
      notifyCharactersChanged(profile.roomId, ownerId);
      return entry;
    },
    { isPlayerAuthenticated: true, body: CharacterModel.renameModel },
  )
  .post(
    '/move',
    ({ body, profile }) => {
      const { ownerIds, entry } = CharacterService.move(profile.roomId, profile.userId, body);
      for (const ownerId of ownerIds) notifyCharactersChanged(profile.roomId, ownerId);
      if (ownerIds.length > 1) resendCharacterLinks(profile.roomId);
      return entry;
    },
    { isPlayerAuthenticated: true, body: CharacterModel.relocateModel },
  )
  .post(
    '/copy',
    async ({ body, profile }) => {
      const { ownerId, entry } = await CharacterService.copy(profile.roomId, profile.userId, body);
      notifyCharactersChanged(profile.roomId, ownerId);
      return entry;
    },
    { isPlayerAuthenticated: true, body: CharacterModel.relocateModel },
  )
  .delete(
    '/',
    async ({ body, profile }) => {
      const { ownerId, trashId } = await CharacterService.delete(
        profile.roomId,
        profile.userId,
        body,
      );
      notifyCharactersChanged(profile.roomId, ownerId);
      return { trashId };
    },
    {
      isPlayerAuthenticated: true,
      body: CharacterModel.deleteModel,
      response: CharacterModel.deleteResult,
    },
  )
  .post(
    '/restore',
    ({ body, profile }) => {
      const { ownerId, entry } = CharacterService.restore(profile.roomId, profile.userId, body);
      notifyCharactersChanged(profile.roomId, ownerId);
      return entry;
    },
    {
      isPlayerAuthenticated: true,
      body: CharacterModel.restoreModel,
      response: CharacterModel.treeEntry,
    },
  )
  .get(
    '/:characterId',
    ({ params, profile }) =>
      CharacterService.get(profile.roomId, params.characterId, profile.userId),
    {
      isPlayerAuthenticated: true,
      params: t.Object({ id: t.String(), characterId: t.String({ maxLength: 64 }) }),
      response: CharacterModel.characterModel,
    },
  );
