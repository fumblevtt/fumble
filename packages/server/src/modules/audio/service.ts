import {
  type AudioAction,
  type AudioLibraryEntry,
  type AudioPlayback,
  type TreeEntry,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { BadRequestError } from '@server/exceptions';
import { notifyRoomAdmins, socketServerRef } from '@server/socket-server';
import { AudioLibrary } from '@server/storage/audio-library';
import { AudioStore } from '@server/store/audio';
import { SocketStore } from '@server/store/socket';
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

  static async remove(roomId: string, path: string, tabId?: string) {
    const ids = (await tree.list(roomId)).flatMap((entry) =>
      entry.id && isWithin(entry.path, path) ? [entry.id] : [],
    );
    const trashId = tabId ? tree.trash(roomId, { path }, tabId) : null;
    if (!trashId) await tree.delete(roomId, { path });

    const stopped = ids.filter((id) => AudioStore.stop(roomId, id));
    if (stopped.length) this.broadcast(roomId);
    this.notify(roomId);
    return trashId;
  }

  static restore(roomId: string, trashId: string) {
    const entry = tree.restore(roomId, trashId);
    this.notify(roomId);
    return withTrack(roomId, entry);
  }

  static getFile(roomId: string, trackId: string) {
    const path = tree.getFileById(roomId, trackId);
    return { path, type: audioTypeOf(path) };
  }

  static control(roomId: string, action: AudioAction) {
    const [kind] = action;
    if (kind === 'play' || kind === 'playOnce') AudioLibrary.hold(roomId, [action[1]], false);
    if (kind === 'pause' || kind === 'stop') AudioLibrary.hold(roomId, [action[1]], true);
    if (kind === 'stopAll') {
      const trackIds = AudioStore.snapshot(roomId).map((track) => track.trackId);
      AudioLibrary.hold(roomId, trackIds, true);
    }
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
    this.followScenes(roomId, sceneId);
    this.notify(roomId);
    return this.sceneTracks(roomId, sceneId);
  }

  /** Scene tracks play while someone is in one of their scenes; a paused or stopped one stays so. */
  static followScenes(roomId: string, openedSceneId?: string) {
    const occupied = new Set(
      SocketStore.getRoomSockets(roomId)
        .filter((socket) => !socket.data.viewer)
        .map((socket) => socket.data.sceneId),
    );
    const scenes = AudioLibrary.trackScenes(roomId);
    let changed = false;
    for (const { trackId, paused } of AudioStore.snapshot(roomId)) {
      const sceneIds = scenes.get(trackId);
      if (!paused && sceneIds && !sceneIds.some((id) => occupied.has(id))) {
        changed = AudioStore.stop(roomId, trackId) || changed;
      }
    }
    if (openedSceneId && occupied.has(openedSceneId)) {
      const playing = new Set(AudioStore.snapshot(roomId).map((track) => track.trackId));
      const held = AudioLibrary.heldTrackIds(roomId, openedSceneId);
      for (const trackId of this.sceneTracks(roomId, openedSceneId)) {
        if (playing.has(trackId) || held.has(trackId)) continue;
        changed = this.apply(roomId, ['play', trackId]) || changed;
      }
    }
    if (changed) this.broadcast(roomId);
  }

  /** With each track's scenes, so clients mute those of scenes they are not in. */
  static snapshot(roomId: string): AudioPlayback[] {
    const scenes = AudioLibrary.trackScenes(roomId);
    return AudioStore.snapshot(roomId).map((track) => ({
      ...track,
      sceneIds: scenes.get(track.trackId) ?? [],
    }));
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
      case 'play':
      case 'playOnce': {
        const stored = AudioLibrary.find(roomId, action[1]);
        if (!stored) return false;
        const once = action[0] === 'playOnce';
        // From the start, whatever is playing, without changing the track's own loop.
        if (once) AudioStore.stop(roomId, action[1]);
        AudioStore.play(roomId, action[1], {
          volume: stored.volume,
          loop: stored.loop && !once,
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
    socketServerRef.current?.to(roomId).emit(WebsocketEvents.AUDIO_STATE, this.snapshot(roomId));
  }
}
