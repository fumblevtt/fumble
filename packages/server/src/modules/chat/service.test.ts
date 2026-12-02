import { afterEach, describe, expect, test } from 'bun:test';
import { Permission } from '@fumblevtt/shared';
import {
  BadRequestError,
  ForbiddenError,
  ResourceNotFoundError,
  UnauthorizedError,
} from '@server/exceptions';
import { cleanupTestStorage, createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { PermissionService } from '@server/modules/permission/service';
import { ChatService } from './service';

const db = getTestDatabase();

afterEach(() => {
  cleanupTestStorage();
  for (const table of ['chat_message', 'player', 'account_room']) db.run(`DELETE FROM ${table}`);
  db.run('PRAGMA defer_foreign_keys = ON');
});

function addPlayer(roomId: string, name: string, permission = Permission.Player): string {
  const id = crypto.randomUUID();
  db.query('INSERT INTO player (id, room_id, name, permission) VALUES (?, ?, ?, ?)').run(
    id,
    roomId,
    name,
    permission,
  );
  return id;
}

describe('ChatService', () => {
  test("signs messages and rolls with the player's current name", () => {
    const { roomId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Agent Smith');
    db.query('UPDATE player SET name = ? WHERE id = ?').run('Agent Jones', userId);
    expect(ChatService.send({ roomId, userId }, { text: 'hello' }).playerName).toBe('Agent Jones');
    const roll = ChatService.send({ roomId, userId }, { text: '/r 2d6+1' });
    expect(roll).toMatchObject({ kind: 'roll', formula: '2d6+1', playerName: 'Agent Jones' });
  });

  test('deletes single messages and clears the chat of one room only', () => {
    const { roomId } = createRoomFixture(db);
    const { roomId: otherRoomId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Agent');
    const otherId = addPlayer(otherRoomId, 'Other');
    const viewer = { roomId, userId, isAdmin: true };
    const first = ChatService.send({ roomId, userId }, { text: 'one' });
    ChatService.send({ roomId, userId }, { text: 'two' });
    ChatService.send({ roomId: otherRoomId, userId: otherId }, { text: 'elsewhere' });

    ChatService.delete(viewer, first.id);
    expect(ChatService.list(viewer).map((message) => message.id)).not.toContain(first.id);
    expect(() => ChatService.delete({ ...viewer, roomId: otherRoomId }, first.id)).toThrow(
      ResourceNotFoundError,
    );

    ChatService.clear(roomId);
    expect(ChatService.list(viewer)).toEqual([]);
    expect(ChatService.list({ roomId: otherRoomId, userId: otherId, isAdmin: true })).toHaveLength(
      1,
    );
  });

  test('shows whispers only to their sender and the gamemasters and assistants', () => {
    const { roomId, ownerId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Sender');
    const otherId = addPlayer(roomId, 'Other');
    ChatService.roll({ roomId, userId }, { formula: '1d6', label: 'Secret', whisper: true });

    expect(ChatService.list({ roomId, userId, isAdmin: false })).toHaveLength(1);
    expect(ChatService.list({ roomId, userId: ownerId, isAdmin: true })).toHaveLength(1);
    expect(ChatService.list({ roomId, userId: otherId, isAdmin: false })).toHaveLength(0);
  });

  test('whispers to bracketed names, seen only by the sender and those players', () => {
    const { roomId, ownerId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Sender');
    const knightId = addPlayer(roomId, 'Sir Lance-a-lot');
    const otherId = addPlayer(roomId, 'Other');
    const whisper = ChatService.send(
      { roomId, userId },
      { text: '/w [sir lance-a-lot] [Sir Lance-a-lot] the door\nis trapped' },
    );
    expect(whisper).toMatchObject({
      kind: 'text',
      text: 'the door\nis trapped',
      recipients: [{ id: knightId, name: 'Sir Lance-a-lot' }],
    });

    const sees = (id: string, isAdmin = false) =>
      ChatService.list({ roomId, userId: id, isAdmin }).length;
    expect([sees(userId), sees(knightId), sees(otherId), sees(ownerId, true)]).toEqual([
      1, 1, 0, 0,
    ]);

    expect(() => ChatService.send({ roomId, userId }, { text: '/w [Nobody] hi' })).toThrow(
      BadRequestError,
    );
    expect(() => ChatService.send({ roomId, userId }, { text: '/w Other hi' })).toThrow(
      BadRequestError,
    );
  });

  test('/me sends what the sender does, and stays one when edited', () => {
    const { roomId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Agent');
    const emote = ChatService.send({ roomId, userId }, { text: '/me  checks the door ' });
    expect(emote).toMatchObject({ kind: 'text', text: 'checks the door', emote: true });
    const edited = ChatService.edit({ roomId, userId, isAdmin: false }, emote.id, 'kicks it');
    expect(edited).toMatchObject({ text: 'kicks it', emote: true });
    expect(() => ChatService.send({ roomId, userId }, { text: '/me' })).toThrow(BadRequestError);
    // Only the command: a word that starts with "me" is a message.
    expect(ChatService.send({ roomId, userId }, { text: '/meow' })).not.toHaveProperty('emote');
  });

  test('lets players edit and delete only their own text messages', () => {
    const { roomId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Agent');
    const otherId = addPlayer(roomId, 'Other');
    const me = { roomId, userId, isAdmin: false };
    const text = ChatService.send({ roomId, userId }, { text: 'helo' });
    const roll = ChatService.send({ roomId, userId }, { text: '/r 1d6' });

    expect(ChatService.edit(me, text.id, ' hello ')).toMatchObject({
      text: 'hello',
      editedAt: expect.any(Number),
    });
    expect(ChatService.list(me)[0]).toMatchObject({ text: 'hello' });
    expect(() => ChatService.edit({ ...me, userId: otherId }, text.id, 'x')).toThrow(
      ForbiddenError,
    );
    expect(() => ChatService.delete(me, roll.id)).toThrow(ForbiddenError);

    ChatService.delete(me, text.id);
    expect(ChatService.list(me).map((message) => message.id)).toEqual([roll.id]);
  });

  test('chat allows /r, the dice panel needs its own permission', () => {
    const { roomId } = createRoomFixture(db);
    const userId = addPlayer(roomId, 'Agent');
    const deny = (permission: string) => {
      db.run('DELETE FROM role_permission');
      db.query(
        'INSERT INTO role_permission (room_id, role, permission, allowed) VALUES (?, ?, ?, 0)',
      ).run(roomId, Permission.Player, permission);
      PermissionService.clearCache();
    };
    const panelRoll = () => ChatService.roll({ roomId, userId }, { formula: '1d6', label: 'd6' });

    deny('rollDice');
    expect(panelRoll).toThrow(ForbiddenError);
    expect(ChatService.send({ roomId, userId }, { text: '/r 1d6' }).kind).toBe('roll');

    deny('chat');
    expect(panelRoll().kind).toBe('roll');
    expect(() => ChatService.send({ roomId, userId }, { text: '/r 1d6' })).toThrow(ForbiddenError);
    db.run('DELETE FROM role_permission');
    PermissionService.clearCache();
  });

  test('refuses players that are gone or may not chat', () => {
    const { roomId } = createRoomFixture(db);
    expect(() => ChatService.send({ roomId, userId: 'gone' }, { text: 'hello' })).toThrow(
      UnauthorizedError,
    );
    const viewerId = addPlayer(roomId, 'Viewer', Permission.Viewer);
    expect(() => ChatService.send({ roomId, userId: viewerId }, { text: 'hello' })).toThrow(
      ForbiddenError,
    );
  });
});
