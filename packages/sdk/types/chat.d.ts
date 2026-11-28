type JsonObject = Record<string, unknown>;
type MessageBase = {
    id: string;
    playerId: string;
    playerName: string;
    characterId?: string;
    characterName?: string;
    at: number;
    whisper?: boolean;
};
export type TextMessage = MessageBase & {
    kind: 'text';
    text: string;
};
/** Dice are rolled on the server, so other players can trust the result. */
export type Roll = MessageBase & {
    kind: 'roll';
    label: string;
    formula: string;
    dice: number[];
    total: number;
    dropped?: number[];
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
