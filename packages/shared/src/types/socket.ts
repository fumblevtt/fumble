import type { ChatMessage, Roll, RollRequest } from '@fumblevtt/sdk';
import type {
  ChangeSet,
  DocumentSnapshot,
  InteractionPreviewEvent,
  PresenceState,
} from '@drawback/core';
import type { AudioAction, AudioPlayback, UserActions } from '.';

export type SocketError = { error: string };

export type ChatSendInput = { text: string; characterId?: string; whisper?: boolean };

export type CharacterUpdate = {
  id: string;
  /** A JSON Merge Patch of the sheet data since the last update. */
  patch: Record<string, unknown>;
  /** The name entered on the sheet; the file is renamed to match. */
  name?: string;
};

export type NoteUpdate = { clientID: string; changes: unknown };

/** A note as the server holds it while it is open; epoch changes when it is loaded anew. */
export type NoteSession = { epoch: string; version: number; doc: string };

export type BoardChangeResult = { ok: true } | { ok: false; reason: string };

export type BoardRejection = { id: string; reason: string; correction: ChangeSet };

export type ScenePresence = { userId: string; sceneId: string | null };

export type BoardPresence = {
  peerId: string;
  userId: string;
  state: Partial<PresenceState> | null;
};

export type ListenEventMap = {
  /** Answers the scene the connection joined, null for a tab without a scene. */
  [WebsocketEvents.ROOM_JOIN]: (callback: (sceneId: string | null) => void) => void;
  [WebsocketEvents.SCENE_SWITCH]: (sceneId: string, callback: (switched: boolean) => void) => void;
  [WebsocketEvents.SCENE_FOCUS]: () => void;
  [WebsocketEvents.ROOM_LEAVE]: (userId: string) => void;
  [WebsocketEvents.BOARD_CHANGES]: (
    changeSet: ChangeSet,
    ack: (result: BoardChangeResult) => void,
  ) => void;
  [WebsocketEvents.BOARD_PREVIEW]: (preview: InteractionPreviewEvent) => void;
  [WebsocketEvents.BOARD_PRESENCE]: (presence: Partial<PresenceState>) => void;
  [WebsocketEvents.BOARD_PING]: (data: [x: number, y: number]) => void;
  [WebsocketEvents.BOARD_RESYNC]: (callback: (snapshot: DocumentSnapshot | null) => void) => void;
  [WebsocketEvents.SCENE_SAVE]: (callback: (saved: boolean) => void) => void;
  [WebsocketEvents.AUDIO_SYNC]: (callback: (playback: AudioPlayback[]) => void) => void;
  [WebsocketEvents.AUDIO_CONTROL]: (action: AudioAction, sceneId?: string) => void;
  [WebsocketEvents.NOTE_OPEN]: (
    noteId: string,
    callback: (session: NoteSession | null) => void,
  ) => void;
  [WebsocketEvents.NOTE_PUSH]: (
    data: { noteId: string; version: number; updates: NoteUpdate[] },
    callback: (accepted: boolean) => void,
  ) => void;
  /** Answers null when the server no longer has the updates since the version. */
  [WebsocketEvents.NOTE_PULL]: (
    data: { noteId: string; version: number },
    callback: (updates: NoteUpdate[] | null) => void,
  ) => void;
  [WebsocketEvents.NOTE_CLOSE]: (noteId: string) => void;
  [WebsocketEvents.NOTE_SAVE]: (noteId: string, callback: (saved: boolean) => void) => void;
  [WebsocketEvents.CHAT_SEND]: (
    input: ChatSendInput,
    ack: (result: ChatMessage | SocketError) => void,
  ) => void;
  [WebsocketEvents.ROLL]: (request: RollRequest, ack: (result: Roll | SocketError) => void) => void;
  [WebsocketEvents.CHARACTER_UPDATE]: (
    update: CharacterUpdate,
    ack: (result: { ok: true } | SocketError) => void,
  ) => void;
};

export type EmitEventMap = {
  [WebsocketEvents.ROOM_JOIN]: (userId: string) => void;
  [WebsocketEvents.ROOM_LEAVE]: (userId: string) => void;
  [WebsocketEvents.SCENE_PRESENCE]: (presence: ScenePresence) => void;
  [WebsocketEvents.SCENE_MOVED]: (data: { sceneId: string }) => void;
  [WebsocketEvents.SCENE_ACTIVATE]: (data: { sceneId: string }) => void;
  [WebsocketEvents.SCENES_UPDATE]: () => void;
  [WebsocketEvents.BOARD_CHANGES]: (changeSet: ChangeSet) => void;
  [WebsocketEvents.BOARD_REJECTED]: (rejection: BoardRejection) => void;
  [WebsocketEvents.BOARD_PREVIEW]: (data: {
    peerId: string;
    preview: InteractionPreviewEvent;
  }) => void;
  [WebsocketEvents.BOARD_PRESENCE]: (presence: BoardPresence) => void;
  [WebsocketEvents.BOARD_PING]: (data: [userId: string, x: number, y: number]) => void;
  [WebsocketEvents.BOARD_RESET]: (snapshot: DocumentSnapshot) => void;
  [WebsocketEvents.USER_UPDATE]: (data: UserActions) => void;
  [WebsocketEvents.LOBBY_UPDATE]: () => void;
  [WebsocketEvents.PERMISSIONS_UPDATE]: () => void;
  [WebsocketEvents.TOKENS_UPDATE]: () => void;
  [WebsocketEvents.AUDIO_STATE]: (playback: AudioPlayback[]) => void;
  [WebsocketEvents.AUDIO_LIBRARY_UPDATE]: () => void;
  /** Updates that follow the version, in the order the server applied them. */
  [WebsocketEvents.NOTE_UPDATES]: (data: {
    noteId: string;
    version: number;
    updates: NoteUpdate[];
  }) => void;
  [WebsocketEvents.NOTES_UPDATE]: () => void;
  [WebsocketEvents.CHAT_MESSAGE]: (message: ChatMessage) => void;
  [WebsocketEvents.CHAT_DELETED]: (messageId: string | null) => void;
  [WebsocketEvents.CHAT_UPDATED]: (message: ChatMessage) => void;
  [WebsocketEvents.CHARACTER_UPDATE]: (update: CharacterUpdate) => void;
  [WebsocketEvents.CHARACTERS_UPDATE]: () => void;
  [WebsocketEvents.MODULES_UPDATE]: () => void;
};

export enum WebsocketEvents {
  /** Notifies the other clients of a new connection. */
  ROOM_JOIN = 'room:join',
  /** Sent automatically when a client leaves or disconnects. */
  ROOM_LEAVE = 'room:leave',

  /** The scenes a user shows in any of their tabs, and the one in the tab they used last. */
  SCENE_PRESENCE = 'scene:presence',
  /** Sent by a tab when it gets focus. */
  SCENE_FOCUS = 'scene:focus',
  /** Sent by the server to a connection it moved, e.g. away from a deleted scene. */
  SCENE_MOVED = 'scene:moved',
  /** Shows another scene in a gamemaster's or assistant's tab, without moving their other tabs. */
  SCENE_SWITCH = 'scene:switch',

  /** Change sets: both ways; the server answers the sender with an ack and others with their projection. */
  BOARD_CHANGES = 'board:changes',
  /** A change the server refused, with the records as the sender may see them. */
  BOARD_REJECTED = 'board:rejected',
  BOARD_PREVIEW = 'board:preview',
  /** Cursors, selections and lasers; a null state means the peer left the scene. */
  BOARD_PRESENCE = 'board:presence',
  BOARD_PING = 'board:ping',
  /** Asks for the scene as this user may see it. */
  BOARD_RESYNC = 'board:resync',
  /** The whole scene again, after what this user may see of it changed. */
  BOARD_RESET = 'board:reset',

  SCENE_ACTIVATE = 'scene:activate',
  SCENES_UPDATE = 'scenes:update',
  USER_UPDATE = 'user:update',
  LOBBY_UPDATE = 'lobby:update',
  /** Asked on Ctrl+S to persist the scene immediately; answers whether it was written. */
  SCENE_SAVE = 'scene:save',
  PERMISSIONS_UPDATE = 'permissions:update',
  TOKENS_UPDATE = 'tokens:update',
  AUDIO_SYNC = 'audio:sync',
  AUDIO_CONTROL = 'audio:control',
  AUDIO_STATE = 'audio:state',
  AUDIO_LIBRARY_UPDATE = 'audio:library',
  /** Gamemasters and assistants edit a note together: its changes arrive as note:updates until it is closed. */
  NOTE_OPEN = 'note:open',
  NOTE_PUSH = 'note:push',
  NOTE_PULL = 'note:pull',
  NOTE_CLOSE = 'note:close',
  NOTE_SAVE = 'note:save',
  NOTE_UPDATES = 'note:updates',
  NOTES_UPDATE = 'notes:update',
  /** A chat line; `/r <formula>` rolls dice, `/w [name] [name] <text>` whispers. */
  CHAT_SEND = 'chat:send',
  /** A roll from a character sheet or the dice panel; the server rolls the dice. */
  ROLL = 'roll',
  CHAT_MESSAGE = 'chat:message',
  /** A chat message was deleted, or with null, the whole chat. */
  CHAT_DELETED = 'chat:deleted',
  CHAT_UPDATED = 'chat:updated',
  /** Both ways. */
  CHARACTER_UPDATE = 'character:update',
  CHARACTERS_UPDATE = 'characters:update',
  MODULES_UPDATE = 'modules:update',
}
