import { STORAGE } from '@server/config/storage';
import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import schema from './schema.sql' with { type: 'text' };

export let db: Database;

export function initializeDatabase() {
  if (process.env.NODE_ENV === 'test') {
    db = new Database(':memory:');
    db.transaction(() => {
      db.query('PRAGMA foreign_keys = OFF').run();
      db.run(schema);
    })();
    return;
  }

  const root = STORAGE.getRootDir();
  mkdirSync(root, { recursive: true });
  db = new Database(join(root, 'database.sqlite'), { readwrite: true, create: true });
  db.run(schema);
  migrate();
  seedAdministrator();
}

const hasColumn = (table: string, column: string) =>
  db
    .query<{ name: string }, []>(`PRAGMA table_info("${table}")`)
    .all()
    .some((existing) => existing.name === column);

function addColumn(table: string, column: string, definition: string) {
  if (!hasColumn(table, column)) {
    db.run(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
  }
}

function migrate() {
  addColumn('player', 'alias', 'TEXT');
  addColumn('player', 'avatar_source', 'TEXT');
  addColumn('player', 'avatar_crop', 'TEXT');
  addColumn('audio_track', 'volume', 'REAL NOT NULL DEFAULT 1');
  addColumn('audio_track', 'loop', 'INTEGER NOT NULL DEFAULT 1');
  addColumn('audio_track', 'duration', 'REAL');
  addColumn('audio_track', 'peaks', 'TEXT');
  addColumn('room_module', 'files', 'TEXT');

  // The chat log moved to one JSON body per message: the old table is kept aside, a new one made.
  if (!hasColumn('chat_message', 'body')) {
    db.run('ALTER TABLE chat_message RENAME TO chat_message_legacy');
    db.run('DROP INDEX IF EXISTS chat_message_room');
    db.run(schema);
  }

  // Rolling dice was part of chatting: rooms keep what they had allowed.
  if (db.query<{ user_version: number }, []>('PRAGMA user_version').get()?.user_version === 0) {
    db.run(
      `INSERT OR IGNORE INTO role_permission (room_id, role, permission, allowed)
       SELECT room_id, role, 'rollDice', allowed FROM role_permission WHERE permission = 'chat'`,
    );
    db.run('PRAGMA user_version = 1');
  }

  // Avatars moved from the room's folder to its avatars folder.
  const moved = db
    .query<{ room_id: string; avatar: string }, []>(
      `SELECT room_id, avatar FROM player WHERE avatar LIKE 'avatar-%'`,
    )
    .all();
  for (const { room_id: roomId, avatar } of moved) {
    const from = STORAGE.getRoomFilePath(roomId, avatar);
    const to = STORAGE.getAvatarPath(roomId, avatar);
    if (!existsSync(from) || existsSync(to)) continue;
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  }
}

const DEVELOPMENT_ADMIN_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=2,p=1$KxwNsyrYTTG36krWic+cTzAjifG/U8gDzxwPYRzRrqU$uk1OeolbRsDRX49GnZuMuNxhnwrpuS7kwJ3eMU52LjY';

/** In production from ADMIN_EMAIL/ADMIN_PASSWORD: a password in the source would let anyone in. */
function seedAdministrator() {
  if (db.query(`SELECT 1 FROM accounts WHERE permission = 'Administrator'`).get()) return;

  const isProduction = process.env.NODE_ENV === 'production';
  const email = isProduction ? process.env.ADMIN_EMAIL?.trim().toLowerCase() : 'admin@example.com';
  const password = isProduction ? process.env.ADMIN_PASSWORD : undefined;
  if (!email || (isProduction && !password)) return;

  db.query(
    `INSERT OR IGNORE INTO accounts (id, name, email, password, permission) VALUES ($id, 'Admin', $email, $password, 'Administrator')`,
  ).run({
    $id: isProduction ? crypto.randomUUID() : '00000000-0000-0000-0000-000000000000',
    $email: email,
    $password: password ? Bun.password.hashSync(password) : DEVELOPMENT_ADMIN_PASSWORD_HASH,
  });
}
