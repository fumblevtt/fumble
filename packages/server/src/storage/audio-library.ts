import { type AudioLibraryEntry, type AudioTrack, WAVEFORM_BARS } from '@fumblevtt/shared';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { ResourceNotFoundError } from '@server/exceptions';
import { AUDIO_EXTENSIONS } from '@server/utils/audio-format';
import { t } from 'elysia';
import { TypeCompiler } from 'elysia/type-system';
import { relative, sep } from 'node:path';
import { createFileTree, type TreeRow } from './file-tree';

export const peaksModel = t.Array(t.Integer({ minimum: 0, maximum: 100 }), {
  maxItems: WAVEFORM_BARS,
});

const peaksValidator = TypeCompiler.Compile(peaksModel);

type TrackRow = {
  id: string;
  volume: number;
  loop: number;
  duration: number | null;
  peaks: string | null;
};

const relativePath = (roomId: string, file: string) =>
  relative(STORAGE.getAudioDir(roomId), file).split(sep).join('/');

const LIVE_TRACK = `track.filePath NOT LIKE '\\_trash/%' ESCAPE '\\'`;

const rows = {
  list: (roomId: string): TreeRow[] =>
    db
      .query<{ id: string; filePath: string }, [string]>(
        'SELECT id, filePath FROM audio_track WHERE room_id = ?',
      )
      .all(roomId)
      .map((row) => ({ id: row.id, file: STORAGE.resolve(roomId, 'audio', row.filePath) })),
  insert: (roomId: string, { id, file }: TreeRow) => {
    db.query('INSERT INTO audio_track (id, room_id, filePath) VALUES (?, ?, ?)').run(
      id,
      roomId,
      relativePath(roomId, file),
    );
  },
  relocate: (roomId: string, { id, file }: TreeRow) => {
    db.query('UPDATE audio_track SET filePath = ? WHERE id = ? AND room_id = ?').run(
      relativePath(roomId, file),
      id,
      roomId,
    );
  },
  delete: (roomId: string, ids: string[]) => {
    for (const id of ids) {
      db.query('DELETE FROM audio_track WHERE id = ? AND room_id = ?').run(id, roomId);
    }
  },
};

const tree = createFileTree({
  kind: 'track',
  root: (roomId) => STORAGE.getAudioDir(roomId),
  extension: AUDIO_EXTENSIONS,
  emptyContent: '',
  rows,
  pruneRows: true,
});

function parsePeaks(peaks: string | null): number[] | null {
  if (!peaks) return null;
  try {
    const parsed: unknown = JSON.parse(peaks);
    return peaksValidator.Check(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const toTrack = (row: TrackRow): AudioTrack => ({
  volume: row.volume,
  loop: row.loop === 1,
  duration: row.duration,
  peaks: parsePeaks(row.peaks),
});

export abstract class AudioLibrary {
  static readonly tree = tree;

  static async list(roomId: string): Promise<AudioLibraryEntry[]> {
    const entries = await tree.list(roomId);
    const tracks = new Map(
      db
        .query<TrackRow, [string]>(
          'SELECT id, volume, loop, duration, peaks FROM audio_track WHERE room_id = ?',
        )
        .all(roomId)
        .map((row) => [row.id, toTrack(row)]),
    );
    return entries.map((entry) => ({
      ...entry,
      track: (entry.id && tracks.get(entry.id)) || null,
    }));
  }

  static find(roomId: string, id: string): AudioTrack | null {
    if (!tree.findFileById(roomId, id)) return null;
    const row = db
      .query<TrackRow, [string, string]>(
        'SELECT id, volume, loop, duration, peaks FROM audio_track WHERE id = ? AND room_id = ?',
      )
      .get(id, roomId);
    return row ? toTrack(row) : null;
  }

  static get(roomId: string, id: string): AudioTrack {
    const track = this.find(roomId, id);
    if (!track) throw new ResourceNotFoundError('Track not found');
    return track;
  }

  static sceneTrackIds(roomId: string, sceneId: string): string[] {
    return db
      .query<{ id: string }, [string, string]>(
        `SELECT track.id FROM scene_audio JOIN audio_track track ON track.id = scene_audio.track_id
         WHERE scene_audio.scene_id = ? AND track.room_id = ? AND ${LIVE_TRACK} ORDER BY scene_audio.rowid`,
      )
      .all(sceneId, roomId)
      .map((row) => row.id);
  }

  static trackScenes(roomId: string): Map<string, string[]> {
    const scenes = new Map<string, string[]>();
    const rows = db
      .query<{ trackId: string; sceneId: string }, [string]>(
        `SELECT scene_audio.track_id AS trackId, scene_audio.scene_id AS sceneId FROM scene_audio
         JOIN audio_track track ON track.id = scene_audio.track_id
         WHERE track.room_id = ? AND ${LIVE_TRACK}`,
      )
      .all(roomId);
    for (const { trackId, sceneId } of rows)
      scenes.set(trackId, [...(scenes.get(trackId) ?? []), sceneId]);
    return scenes;
  }

  /** Rewritten in the given order, as the order is the rows'; tracks that stay keep being held. */
  static setSceneTrackIds(sceneId: string, trackIds: readonly string[]) {
    db.transaction(() => {
      const held = new Set(
        db
          .query<{ trackId: string }, [string]>(
            'SELECT track_id AS trackId FROM scene_audio WHERE scene_id = ? AND held = 1',
          )
          .all(sceneId)
          .map((row) => row.trackId),
      );
      db.query(
        `DELETE FROM scene_audio WHERE scene_id = ? AND track_id IN
         (SELECT track.id FROM audio_track track WHERE ${LIVE_TRACK})`,
      ).run(sceneId);
      const insert = db.query(
        'INSERT OR IGNORE INTO scene_audio (scene_id, track_id, held) VALUES (?, ?, ?)',
      );
      for (const trackId of trackIds) insert.run(sceneId, trackId, held.has(trackId) ? 1 : 0);
    })();
  }

  static heldTrackIds(roomId: string, sceneId: string): Set<string> {
    return new Set(
      db
        .query<{ id: string }, [string, string]>(
          `SELECT track.id FROM scene_audio JOIN audio_track track ON track.id = scene_audio.track_id
           WHERE scene_audio.scene_id = ? AND track.room_id = ? AND ${LIVE_TRACK} AND scene_audio.held = 1`,
        )
        .all(sceneId, roomId)
        .map((row) => row.id),
    );
  }

  static hold(roomId: string, trackIds: readonly string[], held: boolean) {
    const update = db.query(
      `UPDATE scene_audio SET held = ? WHERE track_id = ?
       AND track_id IN (SELECT id FROM audio_track WHERE room_id = ?)`,
    );
    db.transaction(() => {
      for (const trackId of trackIds) update.run(held ? 1 : 0, trackId, roomId);
    })();
  }

  static save(roomId: string, id: string, track: AudioTrack) {
    db.query(
      'UPDATE audio_track SET volume = ?, loop = ?, duration = ?, peaks = ? WHERE id = ? AND room_id = ?',
    ).run(
      track.volume,
      track.loop ? 1 : 0,
      track.duration,
      track.peaks && JSON.stringify(track.peaks),
      id,
      roomId,
    );
  }
}
