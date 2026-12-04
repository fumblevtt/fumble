PRAGMA foreign_keys = ON;

-- users with an actual account to log in to the server
CREATE TABLE IF NOT EXISTS "accounts" (
	"id"	TEXT NOT NULL,
	"name"	TEXT NOT NULL,
	"email"	TEXT NOT NULL UNIQUE,
	"password"	TEXT NOT NULL,
	"permission"	text NOT NULL,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	"updated_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	CHECK("permission" IN ('Administrator', 'User'))
);

-- sign-ins through an OAuth/OIDC provider, by the provider's id for the user
CREATE TABLE IF NOT EXISTS "account_identity" (
	"provider"	TEXT NOT NULL,
	"subject"	TEXT NOT NULL,
	"account_id"	TEXT NOT NULL,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("provider", "subject"),
	FOREIGN KEY("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE
);

-- room / game
CREATE TABLE IF NOT EXISTS "room" (
	"id"	TEXT NOT NULL,
	"owner_id"	TEXT NOT NULL,
	"active_scene_id"	TEXT NOT NULL,
	"name"	TEXT NOT NULL,
	"description"	TEXT,
	"image"	TEXT,
	"next_game_at"	INTEGER,
	"created_by"	TEXT NOT NULL,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	"updated_by"	TEXT NOT NULL,
	"updated_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	FOREIGN KEY("active_scene_id") REFERENCES "scene"("id") ON DELETE RESTRICT,
	FOREIGN KEY("owner_id") REFERENCES "player"("id") ON DELETE RESTRICT,
	FOREIGN KEY("created_by") REFERENCES "accounts"("id") ON DELETE RESTRICT,
	FOREIGN KEY("updated_by") REFERENCES "accounts"("id") ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS "account_room" (
	"account_id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	PRIMARY KEY("account_id", "room_id"),
	FOREIGN KEY("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE,
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON DELETE CASCADE
);

-- player/user scoped to a room/game
CREATE TABLE IF NOT EXISTS "player" (
	"id"	TEXT NOT NULL,
	"room_id"	text NOT NULL,
	"scene_id"	TEXT,
	"active_scene_id"	TEXT,
	"name"	text NOT NULL,
	"permission"	text NOT NULL,
	"password"	text,
	"avatar"	BLOB,
	"avatar_source"	TEXT,
	"avatar_crop"	TEXT,
	"color"	TEXT,
	"alias"	TEXT,
	"created_at"	integer NOT NULL DEFAULT (unixepoch('subsec')),
	"updated_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE,
	FOREIGN KEY("scene_id") REFERENCES "scene"("id") ON DELETE SET NULL,
	FOREIGN KEY("active_scene_id") REFERENCES "scene"("id") ON DELETE SET NULL,
	CHECK("permission" IN ('Gamemaster', 'Assistant', 'Player', 'Viewer'))
);

CREATE TABLE IF NOT EXISTS "scene" (
	"id"	text NOT NULL,
	"room_id"	text NOT NULL,
	"name"	text NOT NULL,
	"filePath"	TEXT NOT NULL,
	"created_at"	integer NOT NULL DEFAULT (unixepoch('subsec')),
	"updated_at"	integer NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_scene_path
ON scene(room_id, filePath);

-- notes: markdown files in <room>/notes/<owner>; a row gives a note its id and metadata
CREATE TABLE IF NOT EXISTS "note" (
	"id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	"owner_id"	TEXT NOT NULL,
	"filePath"	TEXT NOT NULL,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	"updated_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE,
	FOREIGN KEY("owner_id") REFERENCES "player"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_note_owner_path
ON note(room_id, owner_id, filePath);

-- links and embeds between notes, resolved within the source's tree; rebuilt from the files
CREATE TABLE IF NOT EXISTS "note_link" (
	"source_id"	TEXT NOT NULL,
	"target_id"	TEXT NOT NULL,
	"kind"	TEXT NOT NULL CHECK ("kind" IN ('link', 'embed')),
	PRIMARY KEY("source_id", "target_id", "kind"),
	FOREIGN KEY("source_id") REFERENCES "note"("id") ON DELETE CASCADE,
	FOREIGN KEY("target_id") REFERENCES "note"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_note_link_target ON note_link(target_id);

CREATE TABLE IF NOT EXISTS "token" (
	"id" TEXT NOT NULL PRIMARY KEY,
	"room_id" TEXT NOT NULL,
	"filePath" TEXT NOT NULL,
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_token_path ON token(room_id, filePath);

CREATE TABLE IF NOT EXISTS "audio_track" (
	"id" TEXT NOT NULL PRIMARY KEY,
	"room_id" TEXT NOT NULL,
	"filePath" TEXT NOT NULL,
	"volume" REAL NOT NULL DEFAULT 1,
	"loop" INTEGER NOT NULL DEFAULT 1,
	"duration" REAL,
	"peaks" TEXT,
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_audio_track_path ON audio_track(room_id, filePath);

-- tracks that play while someone is in the scene; held: paused or stopped by a gamemaster, so opening the scene does not start it
CREATE TABLE IF NOT EXISTS "scene_audio" (
	"scene_id" TEXT NOT NULL,
	"track_id" TEXT NOT NULL,
	"held" INTEGER NOT NULL DEFAULT 0 CHECK("held" IN (0, 1)),
	"volume" REAL NOT NULL DEFAULT 1,
	"loop" INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY("scene_id", "track_id"),
	FOREIGN KEY("scene_id") REFERENCES "scene"("id") ON DELETE CASCADE,
	FOREIGN KEY("track_id") REFERENCES "audio_track"("id") ON DELETE CASCADE
);

-- what each role may do in a room, where it differs from the defaults (see RolePermission)
CREATE TABLE IF NOT EXISTS "role_permission" (
	"room_id"	TEXT NOT NULL,
	"role"	TEXT NOT NULL,
	"permission"	TEXT NOT NULL,
	"allowed"	INTEGER NOT NULL,
	PRIMARY KEY("room_id", "role", "permission"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE,
	CHECK("role" IN ('Gamemaster', 'Assistant', 'Player', 'Viewer')),
	CHECK("allowed" IN (0, 1))
);

-- modules installed in a room (see @fumblevtt/sdk); module_id is the id in its module.json
CREATE TABLE IF NOT EXISTS "room_module" (
	"install_id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	"module_id"	TEXT NOT NULL,
	-- the GitHub link, or 'file:<absolute folder>' for a linked local folder
	"source"	TEXT NOT NULL,
	"manifest"	TEXT NOT NULL,
	-- '<module id>/<content hash>' under <storage>/modules, shared by rooms; null for a linked folder
	"files"	TEXT,
	"installed_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	"enabled"	INTEGER NOT NULL DEFAULT 1,
	PRIMARY KEY("install_id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_room_module ON room_module(room_id, module_id);

-- characters: JSON files in <room>/characters/<player>; module_id caches the file's module
CREATE TABLE IF NOT EXISTS "character" (
	"id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	"player_id"	TEXT NOT NULL,
	"filePath"	TEXT NOT NULL,
	"module_id"	TEXT,
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE,
	FOREIGN KEY("player_id") REFERENCES "player"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_character_path ON character(room_id, player_id, filePath);

-- the latest chat messages and rolls of a room; body is the message's JSON
CREATE TABLE IF NOT EXISTS "chat_message" (
	"id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	"body"	TEXT NOT NULL,
	"created_at"	INTEGER NOT NULL,
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS chat_message_room ON chat_message(room_id, created_at);

CREATE TABLE IF NOT EXISTS "file" (
	"id"	TEXT NOT NULL,
	"room_id"	TEXT NOT NULL,
	"filePath"	TEXT NOT NULL,
	"directory"	INTEGER NOT NULL DEFAULT 0,
	"created_at"	integer NOT NULL DEFAULT (unixepoch('subsec')),
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "share_links" (
	"id"	TEXT NOT NULL,
	"token"	TEXT NOT NULL UNIQUE,
	"room_id"	TEXT NOT NULL UNIQUE,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch('subsec')),
	"created_by"	TEXT NOT NULL,
	PRIMARY KEY("id"),
	FOREIGN KEY("room_id") REFERENCES "room"("id") ON UPDATE CASCADE ON DELETE CASCADE,
	FOREIGN KEY("created_by") REFERENCES "accounts"("id") ON DELETE RESTRICT
);

-- Sessions of accounts and players: their tokens are only good while their session is here (see
-- auth/session.ts). Players' sessions are in a room.
CREATE TABLE IF NOT EXISTS "session" (
	"id"	TEXT NOT NULL,
	"kind"	TEXT NOT NULL,
	"subject_id"	TEXT NOT NULL,
	"room_id"	TEXT,
	"expires_at"	INTEGER NOT NULL,
	"created_at"	INTEGER NOT NULL DEFAULT (unixepoch()),
	PRIMARY KEY("id"),
	CHECK("kind" IN ('account', 'player'))
);
CREATE INDEX IF NOT EXISTS "session_subject" ON "session" ("kind", "subject_id", "room_id");
