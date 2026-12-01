import Elysia from 'elysia';
import {
  BadRequestError,
  ConflictError,
  EmailAlreadyInUseError,
  ForbiddenError,
  GamemasterRequiredError,
  InternalServerError,
  PasswordMismatchError,
  PayloadTooLargeError,
  ResourceNotFoundError,
  SocketNotReadyError,
  UnauthorizedError,
} from './exceptions';
import { AccountRoomsController } from './modules/account-rooms';
import { AdminController } from './modules/admin';
import { AssetsController } from './modules/assets';
import { AudioController } from './modules/audio';
import { AuthController } from './modules/auth';
import { BoardAssetsController } from './board';
import { CharactersController } from './modules/character';
import { ChatController } from './modules/chat';
import { NotesController } from './modules/note';
import { OAuthController } from './modules/oauth';
import { PermissionsController } from './modules/permission';
import { PlayersController } from './modules/player';
import { RoomsController } from './modules/room';
import { ModuleRegistryController, RoomModulesController } from './modules/room-module';
import { ScenesController } from './modules/scene';
import { SetupController } from './modules/setup';
import { TokensController } from './modules/token';

export const webApi = new Elysia({ prefix: '/api' })
  .headers({
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
    'cache-control': 'no-store',
  })
  .error({
    BadRequestError,
    ConflictError,
    EmailAlreadyInUseError,
    ForbiddenError,
    GamemasterRequiredError,
    InternalServerError,
    PasswordMismatchError,
    PayloadTooLargeError,
    ResourceNotFoundError,
    SocketNotReadyError,
    UnauthorizedError,
  })
  .use(SetupController)
  .use(AuthController)
  .use(OAuthController)
  .use(AccountRoomsController)
  .use(AdminController)
  .use(AssetsController)
  .use(BoardAssetsController)
  .use(RoomsController)
  .use(ScenesController)
  .use(NotesController)
  .use(TokensController)
  .use(AudioController)
  .use(PermissionsController)
  .use(PlayersController)
  .use(RoomModulesController)
  .use(ModuleRegistryController)
  .use(CharactersController)
  .use(ChatController);

export type WebAPI = typeof webApi;

export type { NoteDTO, NoteTreeDTO, NoteWithContentDTO } from './modules/note/model';
export type { OAuthErrorCode, OAuthProvider } from './modules/oauth/model';
