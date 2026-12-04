import { STORAGE } from '@server/config/storage';
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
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
  dropNotesWithoutOwner();
  db.run(schema);
  addSceneAudioSettings(db);
  addModuleEnabled(db);
  seedAdministrator();
}

export function addSceneAudioSettings(database: Database) {
  const hasVolume = database
    .query(`SELECT 1 FROM pragma_table_info('scene_audio') WHERE name = 'volume'`)
    .get();
  if (hasVolume) return;
  database.transaction(() => {
    database.run('ALTER TABLE scene_audio ADD COLUMN volume REAL NOT NULL DEFAULT 1');
    database.run('ALTER TABLE scene_audio ADD COLUMN loop INTEGER NOT NULL DEFAULT 1');
    database.run(
      `UPDATE scene_audio SET volume = track.volume, loop = track.loop
       FROM audio_track track WHERE track.id = scene_audio.track_id`,
    );
  })();
}

export function addModuleEnabled(database: Database) {
  const hasEnabled = database
    .query(`SELECT 1 FROM pragma_table_info('room_module') WHERE name = 'enabled'`)
    .get();
  if (!hasEnabled) {
    database.run('ALTER TABLE room_module ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1');
  }
}

function dropNotesWithoutOwner() {
  const hasOwner = db
    .query(`SELECT 1 FROM pragma_table_info('note') WHERE name = 'owner_id'`)
    .get();
  if (!hasOwner) db.run('DROP TABLE IF EXISTS note');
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
