import {
  type AudioAction,
  type AudioLibraryEntry,
  type TreeEntry,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { BadRequestError } from '@server/exceptions';
import { notifyRoomAdmins, socketServerRef } from '@server/socket-server';
import { AudioLibrary } from '@server/storage/audio-library';
import { AudioStore } from '@server/store/audio';
import { audioFormat, audioTypeOf } from '@server/utils/audio-format';
import type { AudioUpdate, AudioUpload } from './model';

const { tree } = AudioLibrary;

const isWithin = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

const withTrack = (roomId: string, entry: TreeEntry): AudioLibraryEntry => ({
  ...entry,
  track: entry.id ? AudioLibrary.find(roomId, entry.id) : null,
});

export abstract class AudioService {
  static list(roomId: string) {
    return AudioLibrary.list(roomId);
  }

  static async upload(roomId: string, { file, name, parentPath }: AudioUpload) {
    const content = new Uint8Array(await file.arrayBuffer());
    const format = audioFormat(content.subarray(0, 16));
    if (!format) throw new BadRequestError('Not a supported audio file');

    const entry = tree.create(roomId, {
      name: name ?? file.name.replace(/\.[^.]*$/, ''),
      parentPath,
      content,
      fileExtension: `.${format.extension}`,
    });
    this.notify(roomId);
    return withTrack(roomId, entry);
  }

  static createFolder(roomId: string, body: { name: string; parentPath?: string | null }) {
    const entry = tree.create(roomId, { ...body, isFolder: true });
    this.notify(roomId);
    return withTrack(roomId, entry);
  }

  static update(roomId: string, trackId: string, change: AudioUpdate) {
    const updated = { ...AudioLibrary.get(roomId, trackId), ...change };
    AudioLibrary.save(roomId, trackId, updated);

    const { volume, loop, duration } = updated;
    if (AudioStore.update(roomId, trackId, { volume, loop, duration })) this.broadcast(roomId);
    this.notify(roomId);
    return withTrack(roomId, tree.getEntryById(roomId, trackId));
  }

  static rename(roomId: string, body: { path: string; name: string }) {
    const entry = tree.rename(roomId, body);
    this.notify(roomId);
    return withTrack(roomId, entry);
  }

  static move(roomId: string, body: { path: string; parentPath: string }) {
    const entry = tree.move(roomId, body);
    this.notify(roomId);
    return withTrack(roomId, entry);
  }

  static async remove(roomId: string, path: string) {
    const ids = (await tree.list(roomId)).flatMap((entry) =>
      entry.id && isWithin(entry.path, path) ? [entry.id] : [],
    );
    await tree.delete(roomId, { path });

    const stopped = ids.filter((id) => AudioStore.stop(roomId, id));
    if (stopped.length) this.broadcast(roomId);
    this.notify(roomId);
  }

  static getFile(roomId: string, trackId: string) {
    const path = tree.getFileById(roomId, trackId);
    return { path, type: audioTypeOf(path) };
  }

  static control(roomId: string, action: AudioAction) {
    if (this.apply(roomId, action)) this.broadcast(roomId);
  }

  static sceneTracks(roomId: string, sceneId: string) {
    return AudioLibrary.sceneTrackIds(roomId, sceneId);
  }

  static setSceneTracks(roomId: string, sceneId: string, trackIds: readonly string[]) {
    for (const trackId of trackIds) AudioLibrary.get(roomId, trackId);
    const removed = this.sceneTracks(roomId, sceneId).filter((id) => !trackIds.includes(id));
    AudioLibrary.setSceneTrackIds(sceneId, trackIds);

    const stopped = removed.filter((id) => AudioStore.stop(roomId, id));
    if (stopped.length) this.broadcast(roomId);
    this.notify(roomId);
    return this.sceneTracks(roomId, sceneId);
  }

  static playScene(roomId: string, sceneId: string) {
    const trackIds = new Set(this.sceneTracks(roomId, sceneId));
    const assigned = AudioLibrary.assignedTrackIds(roomId);
    const playing = new Set<string>();
    for (const { trackId, paused } of AudioStore.snapshot(roomId)) {
      if (assigned.has(trackId) && !trackIds.has(trackId)) AudioStore.stop(roomId, trackId);
      else if (!paused) playing.add(trackId);
    }
    for (const trackId of trackIds) {
      if (!playing.has(trackId)) this.apply(roomId, ['play', trackId]);
    }
    this.broadcast(roomId);
  }

  private static apply(roomId: string, action: AudioAction): boolean {
    switch (action[0]) {
      case 'stopAll':
        return AudioStore.stopAll(roomId);
      case 'stop':
        return AudioStore.stop(roomId, action[1]);
      case 'pause':
        return AudioStore.pause(roomId, action[1]);
      case 'seek':
        return AudioStore.seek(roomId, action[1], action[2]);
      case 'play': {
        const stored = AudioLibrary.find(roomId, action[1]);
        if (!stored) return false;
        AudioStore.play(roomId, action[1], {
          volume: stored.volume,
          loop: stored.loop,
          duration: stored.duration,
        });
        return true;
      }
    }
  }

  private static notify(roomId: string) {
    notifyRoomAdmins(roomId, WebsocketEvents.AUDIO_LIBRARY_UPDATE);
  }

  private static broadcast(roomId: string) {
    socketServerRef.current
      ?.to(roomId)
      .emit(WebsocketEvents.AUDIO_STATE, AudioStore.snapshot(roomId));
  }
}
