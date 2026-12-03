import {
  type AudioAction,
  type AudioLibraryEntry,
  type AudioSettings,
  type TreeEntry,
  WebsocketEvents,
} from '@fumblevtt/shared';
import { BadRequestError, ResourceNotFoundError } from '@server/exceptions';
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
    const playbacks = AudioStore.snapshot(roomId).filter((item) => item.trackId === trackId);
    for (const playback of playbacks) {
      AudioStore.update(
        roomId,
        playback,
        playback.sceneId ? { duration } : { volume, loop, duration },
      );
    }
    if (playbacks.length) this.broadcast(roomId);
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

    const stopped = AudioStore.snapshot(roomId).filter((item) => ids.includes(item.trackId));
    for (const playback of stopped) AudioStore.stop(roomId, playback);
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

  static control(roomId: string, action: AudioAction, sceneId: string | null = null) {
    if (sceneId) this.hold(roomId, action, sceneId);
    if (this.apply(roomId, action, sceneId)) this.broadcast(roomId);
  }

  static sceneTracks(roomId: string, sceneId: string) {
    return AudioLibrary.sceneTracks(roomId, sceneId);
  }

  static setSceneTracks(roomId: string, sceneId: string, trackIds: readonly string[]) {
    for (const trackId of trackIds) AudioLibrary.get(roomId, trackId);
    const removed = this.sceneTracks(roomId, sceneId).filter(
      ({ trackId }) => !trackIds.includes(trackId),
    );
    AudioLibrary.setSceneTrackIds(sceneId, trackIds);

    const stopped = removed.filter(({ trackId }) => AudioStore.stop(roomId, { trackId, sceneId }));
    if (stopped.length) this.broadcast(roomId);
    this.followScenes(roomId, sceneId);
    this.notify(roomId);
    return this.sceneTracks(roomId, sceneId);
  }

  static updateSceneTrack(
    roomId: string,
    sceneId: string,
    trackId: string,
    change: Partial<AudioSettings>,
  ) {
    const track = this.sceneTracks(roomId, sceneId).find((item) => item.trackId === trackId);
    if (!track) throw new ResourceNotFoundError('Track not found');
    AudioLibrary.saveSceneTrack(sceneId, trackId, { ...track, ...change });
    if (AudioStore.update(roomId, { trackId, sceneId }, change)) this.broadcast(roomId);
    this.notify(roomId);
    return this.sceneTracks(roomId, sceneId);
  }

  /** Scene tracks play while someone is in their scene; a paused or stopped one stays so. */
  static followScenes(roomId: string, openedSceneId?: string) {
    const occupied = new Set(
      SocketStore.getRoomSockets(roomId)
        .filter((socket) => !socket.data.viewer)
        .map((socket) => socket.data.sceneId),
    );
    let changed = false;
    for (const playback of AudioStore.snapshot(roomId)) {
      if (!playback.paused && playback.sceneId && !occupied.has(playback.sceneId)) {
        changed = AudioStore.stop(roomId, playback) || changed;
      }
    }
    if (openedSceneId && occupied.has(openedSceneId)) {
      const playing = new Set(this.playingIn(roomId, openedSceneId));
      const held = AudioLibrary.heldTrackIds(roomId, openedSceneId);
      for (const { trackId } of this.sceneTracks(roomId, openedSceneId)) {
        if (playing.has(trackId) || held.has(trackId)) continue;
        changed = this.apply(roomId, ['play', trackId], openedSceneId) || changed;
      }
    }
    if (changed) this.broadcast(roomId);
  }

  private static playingIn(roomId: string, sceneId: string) {
    return AudioStore.snapshot(roomId).flatMap((playback) =>
      playback.sceneId === sceneId ? [playback.trackId] : [],
    );
  }

  private static hold(roomId: string, action: AudioAction, sceneId: string) {
    switch (action[0]) {
      case 'play':
      case 'playOnce':
        return AudioLibrary.hold(roomId, sceneId, [action[1]], false);
      case 'pause':
      case 'stop':
        return AudioLibrary.hold(roomId, sceneId, [action[1]], true);
      case 'stopAll':
        return AudioLibrary.hold(roomId, sceneId, this.playingIn(roomId, sceneId), true);
    }
  }

  private static apply(roomId: string, action: AudioAction, sceneId: string | null): boolean {
    if (action[0] === 'stopAll') return AudioStore.stopAll(roomId, sceneId);
    const target = { trackId: action[1], sceneId };
    switch (action[0]) {
      case 'stop':
        return AudioStore.stop(roomId, target);
      case 'pause':
        return AudioStore.pause(roomId, target);
      case 'seek':
        return AudioStore.seek(roomId, target, action[2]);
      case 'play':
      case 'playOnce': {
        const stored = AudioLibrary.find(roomId, target.trackId);
        const settings = sceneId
          ? this.sceneTracks(roomId, sceneId).find((item) => item.trackId === target.trackId)
          : stored;
        if (!stored || !settings) return false;
        const once = action[0] === 'playOnce';
        // From the start, whatever is playing, without changing the track's own loop.
        if (once) AudioStore.stop(roomId, target);
        AudioStore.play(roomId, target, {
          volume: settings.volume,
          loop: settings.loop && !once,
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
