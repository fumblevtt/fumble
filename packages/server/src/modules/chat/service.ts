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
function base(sender: Sender, permission: RolePermission | null) {
  const player = PlayerService.getEntity(sender);
  if (!player) throw new UnauthorizedError();
  if (permission && !PermissionService.can(sender, permission)) {
    throw new ForbiddenError(`Not allowed: ${permission}`);
  }
  return {
    id: crypto.randomUUID(),
    playerId: player.id,
    playerName: player.alias || player.name,
    at: Date.now(),
  };
}

export const canSee = (message: ChatMessage, viewer: Viewer) =>
  message.playerId === viewer.userId ||
  (message.recipients
    ? message.recipients.some((recipient) => recipient.id === viewer.userId)
    : !message.whisper || viewer.isAdmin);

const WHISPER = /^\/w(?:hisper)?((?:\s*\[[^\]\n]+\])+)\s*([\s\S]*)$/i;

function recipientsOf(roomId: string, names: string[]) {
  const players = PlayerService.getByRoomId(roomId);
  const recipients = new Map<string, string>();
  for (const name of names) {
    const player = players.find(
      (candidate) => (candidate.alias || candidate.name).toLowerCase() === name.toLowerCase(),
    );
    if (!player) throw new BadRequestError(`No player named "${name}"`);
    recipients.set(player.id, player.alias || player.name);
  }
  return [...recipients].map(([id, name]) => ({ id, name }));
}

function getMessage(roomId: string, messageId: string): ChatMessage {
  const row = db
    .query<{ body: string }, { $roomId: string; $id: string }>(
      `SELECT body FROM chat_message WHERE room_id = $roomId AND id = $id`,
    )
    .get({ $roomId: roomId, $id: messageId });
  if (!row) throw new ResourceNotFoundError('Message not found');
  return JSON.parse(row.body);
}

// Players may change only their own text: a deleted roll could hide a bad result.
function ownText(viewer: Viewer, message: ChatMessage) {
  if (message.kind !== 'text' || message.playerId !== viewer.userId) {
    throw new ForbiddenError('Not your message');
  }
  return message;
}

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

  static delete(viewer: Viewer, messageId: string): void {
    const message = getMessage(viewer.roomId, messageId);
    if (!viewer.isAdmin) ownText(viewer, message);
    db.query(`DELETE FROM chat_message WHERE room_id = $roomId AND id = $id`).run({
      $roomId: viewer.roomId,
      $id: messageId,
    });
  }

  static edit(viewer: Viewer, messageId: string, text: string): ChatMessage {
    if (!PermissionService.can(viewer, RolePermission.Chat)) {
      throw new ForbiddenError(`Not allowed: ${RolePermission.Chat}`);
    }
    const message = ownText(viewer, getMessage(viewer.roomId, messageId));
    const trimmed = text.trim();
    if (!trimmed) throw new BadRequestError('Message is empty');
    const edited = { ...message, text: trimmed, editedAt: Date.now() };
    db.query(`UPDATE chat_message SET body = $body WHERE room_id = $roomId AND id = $id`).run({
      $body: JSON.stringify(edited),
      $roomId: viewer.roomId,
      $id: messageId,
    });
    return edited;
  }

  static clear(roomId: string): void {
    db.query(`DELETE FROM chat_message WHERE room_id = $roomId`).run({ $roomId: roomId });
  }

  static send(sender: Sender, { text, characterId, whisper }: ChatSendInput): ChatMessage {
    const message = text.trim();
    if (!message) throw new BadRequestError('Message is empty');
    const command = /^\/r(?:oll)?\s+(.+)$/i.exec(message);
    if (command?.[1]) {
      return this.roll(
        sender,
        { formula: command[1], label: command[1], characterId, whisper },
        RolePermission.Chat,
      );
    }
    const emote = /^\/me(?:\s+([\s\S]*))?$/i.exec(message);
    if (emote) {
      const action = emote[1]?.trim();
      if (!action) throw new BadRequestError('Say what you do: /me waves');
      return store(sender.roomId, {
        ...base(sender, RolePermission.Chat),
        kind: 'text',
        text: action,
        emote: true,
      });
    }
    const whisperTo = WHISPER.exec(message);
    if (whisperTo) {
      const names = [...(whisperTo[1] ?? '').matchAll(/\[([^\]\n]+)\]/g)].map((match) =>
        (match[1] ?? '').trim(),
      );
      const text = whisperTo[2]?.trim();
      if (!text) throw new BadRequestError('Message is empty');
      const recipients = recipientsOf(sender.roomId, names);
      return store(sender.roomId, {
        ...base(sender, RolePermission.Chat),
        kind: 'text',
        text,
        recipients,
      });
    }
    // Sent as is, a mistyped whisper would reach everyone.
    if (/^\/w(?:hisper)?(?:\s|$)/i.test(message)) {
      throw new BadRequestError('Put the names in brackets: /w [Name] message');
    }
    return store(sender.roomId, {
      ...base(sender, RolePermission.Chat),
      kind: 'text',
      text: message,
    });
  }

  /** A character sheet may always roll; the dice panel needs its own permission. */
  static roll(
    sender: Sender,
    request: RollRequest,
    permission = request.characterId ? null : RolePermission.RollDice,
  ): Roll {
    if (
      new TextEncoder().encode(JSON.stringify(request.data ?? {})).byteLength > MAX_ROLL_DATA_BYTES
    ) {
      throw new BadRequestError('Roll data is too large');
    }
    const from = base(sender, permission);
    const character = request.characterId
      ? CharacterService.get(sender.roomId, request.characterId, sender.userId)
      : null;
    const { dice, total, dropped, exploded } = rollDice(request.formula);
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
      ...(exploded.length ? { exploded } : {}),
      ...(request.data ? { data: request.data } : {}),
      ...(request.whisper ? { whisper: true } : {}),
    };
    store(sender.roomId, roll);
    return roll;
  }
}
