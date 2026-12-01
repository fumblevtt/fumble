import { isAbsolute, relative, resolve, sep } from 'path';
import { validatePath } from '@server/utils/path';

export const STORAGE = {
  getRootDir(): string {
    const path = process.env.STORAGE_ROOT;
    if (!path?.trim()) throw new Error('STORAGE_ROOT is required (e.g. STORAGE_ROOT=./.storage)');
    return resolve(process.cwd(), path.trim());
  },

  resolve(...paths: string[]): string {
    const root = this.getRootDir();
    const out = resolve(root, ...paths.flatMap(validatePath));
    const rel = relative(root, out);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw new Error('Path would escape storage root');
    return out;
  },

  getSceneFilePath(roomId: string, name: string) {
    return this.resolve(roomId, 'scenes', `${name}.board.json`);
  },

  getRoomRoot(roomId: string) {
    return this.resolve(roomId);
  },

  getSceneDir(roomId: string) {
    return this.resolve(roomId, 'scenes');
  },

  getNoteDir(roomId: string, ownerId: string) {
    return this.resolve(roomId, 'notes', ownerId);
  },

  getTokenDir(roomId: string) {
    return this.resolve(roomId, 'tokens');
  },

  getCharacterDir(roomId: string, playerId: string) {
    return this.resolve(roomId, 'characters', playerId);
  },

  getModuleFilesDir(files: string) {
    return this.resolve('modules', files);
  },

  getModuleDownloadDir(downloadId?: string) {
    return downloadId
      ? this.resolve('module-downloads', downloadId)
      : this.resolve('module-downloads');
  },

  getAudioDir(roomId: string) {
    return this.resolve(roomId, 'audio');
  },

  getAvatarPath(roomId: string, fileName: string) {
    return this.resolve(roomId, 'avatars', fileName);
  },

  getRoomFilePath(roomId: string, fileName: string) {
    return this.resolve(roomId, fileName);
  },

  /** A scene row's filePath, relative to the room's scenes folder. */
  getSceneFileByPath(roomId: string, filePath: string) {
    return this.resolve(roomId, 'scenes', filePath);
  },
};
