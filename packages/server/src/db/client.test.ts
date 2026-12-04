import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { addModuleEnabled, addSceneAudioSettings } from './client';

test('scene audio of an existing database keeps the volume and loop of its track', () => {
  const database = new Database(':memory:');
  database.run('CREATE TABLE audio_track (id TEXT, volume REAL, loop INTEGER)');
  database.run('CREATE TABLE scene_audio (scene_id TEXT, track_id TEXT, held INTEGER)');
  database.run(`INSERT INTO audio_track VALUES ('rain', 0.3, 0)`);
  database.run(`INSERT INTO scene_audio VALUES ('tavern', 'rain', 1)`);

  addSceneAudioSettings(database);
  addSceneAudioSettings(database);
  expect(database.query('SELECT * FROM scene_audio').all()).toEqual([
    { scene_id: 'tavern', track_id: 'rain', held: 1, volume: 0.3, loop: 0 },
  ]);
});

test('modules of an existing database are enabled', () => {
  const database = new Database(':memory:');
  database.run('CREATE TABLE room_module (module_id TEXT)');
  database.run(`INSERT INTO room_module VALUES ('dg')`);

  addModuleEnabled(database);
  addModuleEnabled(database);
  expect(database.query('SELECT * FROM room_module').all()).toEqual([
    { module_id: 'dg', enabled: 1 },
  ]);
});
