import type { ChatMessage, Roll, RollRequest } from '@fumblevtt/sdk';
import { type ChatSendInput, RolePermission } from '@fumblevtt/shared';
import { db } from '@server/db/client';
import {
  BadRequestError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { CharacterService } from '@server/modules/character/service';
import { PermissionService } from '@server/modules/permission/service';
import { PlayerService } from '@server/modules/player/service';
import { rollDice } from './dice';

const HISTORY = 500;
const MAX_ROLL_DATA_BYTES = 4096;

type Sender = { roomId: string; userId: string };
type Viewer = Sender & { isAdmin: boolean };

function store(roomId: string, message: ChatMessage): ChatMessage {
  db.transaction(() => {
    db.query(
      `INSERT INTO chat_message (id, room_id, body, created_at) VALUES ($id, $roomId, $body, $at)`,
    ).run({ $id: message.id, $roomId: roomId, $body: JSON.stringify(message), $at: message.at });
    db.query(
      `DELETE FROM chat_message WHERE room_id = $roomId AND id NOT IN
         (SELECT id FROM chat_message WHERE room_id = $roomId ORDER BY created_at DESC LIMIT $keep)`,
    ).run({ $roomId: roomId, $keep: HISTORY });
  })();
  return message;
}

/** The player's current name: the session's copy goes stale when they are renamed. */
function base(sender: Sender) {
  const player = PlayerService.getEntity(sender);
  if (!player) throw new UnauthorizedError();
  if (!PermissionService.can(sender, RolePermission.Chat)) {
    throw new ForbiddenError(`Not allowed: ${RolePermission.Chat}`);
  }
  return {
    id: crypto.randomUUID(),
    playerId: player.id,
    playerName: player.alias || player.name,
    at: Date.now(),
  };
}

export const canSee = (message: ChatMessage, viewer: Viewer) =>
  !message.whisper || viewer.isAdmin || message.playerId === viewer.userId;

export abstract class ChatService {
  static list(viewer: Viewer): ChatMessage[] {
    return db
      .query<{ body: string }, { $roomId: string; $keep: number }>(
        `SELECT body FROM chat_message WHERE room_id = $roomId ORDER BY created_at DESC LIMIT $keep`,
      )
      .all({ $roomId: viewer.roomId, $keep: HISTORY })
      .map((row): ChatMessage => JSON.parse(row.body))
      .filter((message) => canSee(message, viewer))
      .reverse();
  }

  static delete(roomId: string, messageId: string): void {
    const { changes } = db
      .query(`DELETE FROM chat_message WHERE room_id = $roomId AND id = $id`)
      .run({ $roomId: roomId, $id: messageId });
    if (!changes) throw new ResourceNotFoundError('Message not found');
  }

  static clear(roomId: string): void {
    db.query(`DELETE FROM chat_message WHERE room_id = $roomId`).run({ $roomId: roomId });
  }

  static send(sender: Sender, { text, characterId, whisper }: ChatSendInput): ChatMessage {
    const message = text.trim();
    if (!message) throw new BadRequestError('Message is empty');
    const command = /^\/r(?:oll)?\s+(.+)$/i.exec(message);
    if (command?.[1]) {
      return this.roll(sender, { formula: command[1], label: command[1], characterId, whisper });
    }
    return store(sender.roomId, { ...base(sender), kind: 'text', text: message });
  }

  static roll(sender: Sender, request: RollRequest): Roll {
    if (
      new TextEncoder().encode(JSON.stringify(request.data ?? {})).byteLength > MAX_ROLL_DATA_BYTES
    ) {
      throw new BadRequestError('Roll data is too large');
    }
    const from = base(sender);
    const character = request.characterId
      ? CharacterService.get(sender.roomId, request.characterId, sender.userId)
      : null;
    const { dice, total, dropped } = rollDice(request.formula);
    const roll: Roll = {
      ...from,
      ...(character ? { characterId: character.id, characterName: character.name } : {}),
      ...(character?.moduleId ? { moduleId: character.moduleId } : {}),
      kind: 'roll',
      label: request.label.trim() || request.formula,
      formula: request.formula.trim(),
      dice,
      total,
      ...(dropped.length ? { dropped } : {}),
      ...(request.data ? { data: request.data } : {}),
      ...(request.whisper ? { whisper: true } : {}),
    };
    store(sender.roomId, roll);
    return roll;
  }
}
