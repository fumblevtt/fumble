type JsonObject = Record<string, unknown>;
type MessageBase = {
  id: string;
  playerId: string;
  playerName: string;
  characterId?: string;
  characterName?: string;
  at: number;
  /** Seen by the sender and the gamemasters and assistants. */
  whisper?: boolean;
  /** Seen only by the sender and these players, gamemasters included. */
  recipients?: {
    id: string;
    name: string;
  }[];
  editedAt?: number;
};
export type TextMessage = MessageBase & {
  kind: 'text';
  text: string;
  /** Sent with /me: what the sender does, shown after their name ("Alice waves"). */
  emote?: true;
};
/** Dice are rolled on the server, so other players can trust the result. */
export type Roll = MessageBase & {
  kind: 'roll';
  label: string;
  formula: string;
  dice: number[];
  total: number;
  dropped?: number[];
  /** Dice that rolled their maximum; each is followed by the die it added. */
  exploded?: number[];
  moduleId?: string;
  data?: JsonObject;
};
export type ChatMessage = TextMessage | Roll;
export type RollRequest = {
  formula: string;
  label: string;
  characterId?: string;
  data?: JsonObject;
  whisper?: boolean;
};
export {};
