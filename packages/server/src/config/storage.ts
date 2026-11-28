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
    return this.resolve(roomId, 'scenes', `${name}.excalidraw`);
  },

  getRoomRoot(roomId: string) {
    return this.resolve(roomId);
  },

  getSceneDir(roomId: string) {
    return this.resolve(roomId, 'scenes');
  },

  getNoteDir(roomId: string) {
    return this.resolve(roomId, 'notes');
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

  /** Legacy rows store only the folder, newer rows the full file path. */
  getSceneFilePathForContent(roomId: string, name: string, filePathFromDb: string) {
    return filePathFromDb.endsWith('.excalidraw')
      ? this.resolve(roomId, 'scenes', filePathFromDb)
      : this.resolve(roomId, 'scenes', filePathFromDb, `${name}.excalidraw`);
  },
};
