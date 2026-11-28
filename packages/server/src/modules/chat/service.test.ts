import { afterEach, describe, expect, test } from 'bun:test';
import { Permission } from '@fumblevtt/shared';
import { ForbiddenError, ResourceNotFoundError, UnauthorizedError } from '@server/exceptions';
import { cleanupTestStorage, createRoomFixture, getTestDatabase } from '@server/test/helpers';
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

    ChatService.delete(roomId, first.id);
    expect(ChatService.list(viewer).map((message) => message.id)).not.toContain(first.id);
    expect(() => ChatService.delete(otherRoomId, first.id)).toThrow(ResourceNotFoundError);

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
