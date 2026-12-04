import type { ModuleManifest } from '@fumblevtt/sdk';
import { STORAGE } from '@server/config/storage';
import { db } from '@server/db/client';
import { BadRequestError, ResourceNotFoundError } from '@server/exceptions';
import { validatePath } from '@server/utils/path';
import { TypeCompiler } from 'elysia/type-system';
import { unzipSync } from 'fflate';
import { mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import {
  type KnownModule,
  type ModuleDownload,
  type PreparedModule,
  type RoomModuleChanges,
  type RoomModuleDTO,
  RoomModuleModel,
  type RoomModuleSource,
} from './model';

const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
const MAX_FILES = 2000;
const OWNER = /^[A-Za-z0-9-]{1,39}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_HOSTS = new Set([
  'github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
]);
const FOLDER_PREFIX = 'file:';
const UPLOAD_PREFIX = 'upload:';
const KNOWN_MODULES: KnownModule[] = [];
const manifestValidator = TypeCompiler.Compile(RoomModuleModel.manifest);
const uploadPaths = TypeCompiler.Compile(RoomModuleModel.uploadPaths);

type Row = {
  install_id: string;
  module_id: string;
  source: string;
  manifest: string;
  files: string | null;
  enabled: number;
};

type Staged = {
  manifest: ModuleManifest;
  source: string;
  dir: string | null;
  files: string | null;
};

const DOWNLOAD_TTL_MS = 60 * 60 * 1000;
const downloads = new Map<string, Staged & { expires: ReturnType<typeof setTimeout> }>();

/** Moves and removes in the shared module folders one at a time, so none is removed while used. */
let storeQueue: Promise<unknown> = Promise.resolve();
function inStore<T>(task: () => Promise<T>): Promise<T> {
  const result = storeQueue.then(task);
  storeQueue = result.catch(() => undefined);
  return result;
}

const isWithin = (path: string, folder: string) => path === folder || path.startsWith(folder + sep);

function resolveWithin(root: string, path: string): string {
  const out = resolve(root, ...validatePath(path));
  const rel = relative(root, out);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new BadRequestError('Path would escape its root');
  }
  return out;
}

function parseManifest(raw: unknown): ModuleManifest {
  if (!manifestValidator.Check(raw)) throw new BadRequestError('module.json is invalid');
  return raw;
}

const folderOf = (source: string) =>
  source.startsWith(FOLDER_PREFIX) ? source.slice(FOLDER_PREFIX.length) : null;

export function githubArchive(link: string): { zipUrl: string; folder: string } {
  const invalid = new BadRequestError(
    'Enter a GitHub link: a repository, a folder in it, a release, or a release .zip',
  );
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw invalid;
  }
  if (
    url.protocol !== 'https:' ||
    (url.hostname !== 'github.com' && url.hostname !== 'www.github.com')
  ) {
    throw invalid;
  }
  const [owner = '', name = '', kind, ...rest] = url.pathname.split('/').filter(Boolean);
  const repo = name.replace(/\.git$/, '');
  if (!OWNER.test(owner) || !REPO.test(repo)) throw invalid;
  const base = `https://github.com/${owner}/${repo}`;
  const [first, second] = rest;

  if (kind === undefined) return { zipUrl: `${base}/archive/HEAD.zip`, folder: '' };
  if (kind === 'tree' && first) {
    // A branch name containing '/' is read as branch + folder; link the repo or a release instead.
    const folder = validatePath(rest.slice(1).join('/')).join('/');
    return { zipUrl: `${base}/archive/${encodeURIComponent(first)}.zip`, folder };
  }
  if (kind === 'releases' && first === 'tag' && second) {
    return { zipUrl: `${base}/archive/refs/tags/${encodeURIComponent(second)}.zip`, folder: '' };
  }
  if (
    (kind === 'archive' || (kind === 'releases' && first === 'download')) &&
    url.pathname.endsWith('.zip')
  ) {
    const path = [kind, ...rest].map(encodeURIComponent).join('/');
    return { zipUrl: `${base}/${path}`, folder: '' };
  }
  throw invalid;
}

async function download(zipUrl: string): Promise<Uint8Array> {
  let url = zipUrl;
  for (let redirects = 0; ; redirects++) {
    if (!GITHUB_HOSTS.has(new URL(url).hostname) || redirects > 5) {
      throw new BadRequestError('GitHub sent the download somewhere unexpected');
    }
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        cache: 'no-store',
        headers: { 'user-agent': 'fumblevtt', 'cache-control': 'no-cache' },
      });
    } catch {
      throw new BadRequestError('Could not reach GitHub');
    }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok || !response.body) {
      throw new BadRequestError(
        `GitHub answered ${response.status}. Is the repository public and the link right?`,
      );
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_ARCHIVE_BYTES) throw new BadRequestError('The download is too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
}

/** A GitHub archive wraps everything in a '<repo>-<ref>/' folder; that is fine. */
export function unpackModule(archive: Uint8Array, folder = ''): Map<string, Uint8Array> {
  let unpacked = 0;
  let count = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(archive, {
      // Trusts the sizes the ZIP declares.
      filter: (file) => {
        unpacked += file.originalSize;
        count += 1;
        if (unpacked > MAX_UNPACKED_BYTES || count > MAX_FILES) {
          throw new BadRequestError('The archive is too large');
        }
        return !file.name.endsWith('/');
      },
    });
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    throw new BadRequestError('The download is not a valid ZIP archive');
  }

  return moduleFolder(files, folder);
}

function moduleFolder(files: Record<string, Uint8Array>, folder = ''): Map<string, Uint8Array> {
  const inFolder = (dir: string) => !folder || dir === folder || dir.endsWith(`/${folder}`);
  const manifestPath = Object.keys(files)
    .filter((name) => posix.basename(name) === 'module.json' && inFolder(posix.dirname(name)))
    .toSorted((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!manifestPath) {
    throw new BadRequestError(`No module.json found${folder ? ` under ${folder}` : ''}`);
  }
  const root = posix.dirname(manifestPath);
  const prefix = root === '.' ? '' : `${root}/`;

  const module = new Map<string, Uint8Array>();
  for (const [name, content] of Object.entries(files)) {
    if (name.startsWith(prefix)) {
      module.set(validatePath(name.slice(prefix.length)).join('/'), content);
    }
  }
  return module;
}

export function neededFiles(
  files: Map<string, Uint8Array>,
  manifest: ModuleManifest,
): Map<string, Uint8Array> {
  const normalize = (path: string) => posix.normalize(path);
  const loaded = [manifest.esmodule, ...(manifest.styles ?? [])].map(normalize);
  const named = new Set([
    'module.json',
    ...loaded,
    ...(manifest.languages ?? []).map(({ path }) => normalize(path)),
  ]);
  const folders = loaded
    .map((path) => posix.dirname(path))
    .filter((dir) => dir !== '.')
    .map((dir) => `${dir}/`);
  return new Map(
    [...files].filter(
      ([path]) => named.has(path) || folders.some((folder) => path.startsWith(folder)),
    ),
  );
}

function parseManifestFile(content: Uint8Array | undefined): ModuleManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(content));
  } catch {
    throw new BadRequestError('module.json is not valid JSON');
  }
  return parseManifest(raw);
}

async function readFolderManifest(dir: string): Promise<ModuleManifest> {
  let raw: unknown;
  try {
    raw = await Bun.file(join(dir, 'module.json')).json();
  } catch {
    throw new BadRequestError(`No readable module.json in ${dir}`);
  }
  return parseManifest(raw);
}

async function writeFiles(dir: string, files: Map<string, Uint8Array>): Promise<void> {
  try {
    for (const [path, content] of files) {
      const file = resolveWithin(dir, path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, content);
    }
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

function toDTO(roomId: string, row: Row): RoomModuleDTO {
  const manifest = parseManifest(JSON.parse(row.manifest));
  const url = (file: string) => `/api/modules/${roomId}/${row.install_id}/${file}`;
  const folder = folderOf(row.source);
  const uploaded = row.source.startsWith(UPLOAD_PREFIX)
    ? row.source.slice(UPLOAD_PREFIX.length)
    : null;
  return {
    moduleId: row.module_id,
    enabled: row.enabled === 1,
    installId: row.install_id,
    url: folder === null && uploaded === null ? row.source : null,
    folder,
    uploaded,
    title: manifest.title,
    version: manifest.version,
    ...(manifest.description ? { description: manifest.description } : {}),
    esmodule: url(manifest.esmodule),
    styles: (manifest.styles ?? []).map(url),
    languages: (manifest.languages ?? []).map(({ lang, path }) => ({ lang, path: url(path) })),
  };
}

function getRow(roomId: string, moduleId: string): Row | null {
  return db
    .query<Row, { $roomId: string; $moduleId: string }>(
      `SELECT install_id, module_id, source, manifest, files, enabled FROM room_module
       WHERE room_id = $roomId AND module_id = $moduleId`,
    )
    .get({ $roomId: roomId, $moduleId: moduleId });
}

function hashFiles(files: Map<string, Uint8Array>): string {
  const hasher = new Bun.CryptoHasher('sha256');
  for (const [path, content] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    hasher.update(`${path}\0${content.length}\0`);
    hasher.update(content);
  }
  return hasher.digest('hex');
}

async function stageFiles({ manifest, source, files }: PreparedModule): Promise<Staged> {
  if (!files) return { manifest, source, dir: null, files: null };
  const dir = STORAGE.getModuleDownloadDir(crypto.randomUUID());
  await writeFiles(dir, files);
  return { manifest, source, dir, files: `${manifest.id}/${hashFiles(files)}` };
}

/** Removes shared module files once no room uses them. Call within inStore. */
async function releaseFiles(files: string | null): Promise<void> {
  if (!files) return;
  const used = db
    .query<number, { $files: string }>(`SELECT 1 FROM room_module WHERE files = $files`)
    .get({ $files: files });
  if (!used) await rm(STORAGE.getModuleFilesDir(files), { recursive: true, force: true });
}

export async function clearModuleDownloads(): Promise<void> {
  await rm(STORAGE.getModuleDownloadDir(), { recursive: true, force: true });
}

export abstract class RoomModuleService {
  static async prepare(input: RoomModuleSource): Promise<PreparedModule> {
    if (input.url) {
      const { zipUrl, folder } = githubArchive(input.url);
      const files = unpackModule(await download(zipUrl), folder);
      const manifest = parseManifestFile(files.get('module.json'));
      return { manifest, source: input.url.trim(), files: neededFiles(files, manifest) };
    }
    if (input.folder) {
      const dir = resolve(process.cwd(), input.folder);
      return { manifest: await readFolderManifest(dir), source: FOLDER_PREFIX + dir, files: null };
    }
    throw new BadRequestError('Enter the GitHub link or the folder of a module');
  }

  static async stage(input: RoomModuleSource): Promise<Staged> {
    return stageFiles(await this.prepare(input));
  }

  static async download(input: RoomModuleSource): Promise<ModuleDownload> {
    return this.keep(await this.stage(input));
  }

  static async upload(files: File[], input: string[] | string): Promise<ModuleDownload> {
    let paths: unknown = input;
    if (typeof input === 'string') {
      try {
        paths = JSON.parse(input);
      } catch {
        paths = null;
      }
    }
    if (!uploadPaths.Check(paths) || paths.length !== files.length) {
      throw new BadRequestError('Each file needs its path');
    }
    if (files.length > MAX_FILES) throw new BadRequestError('The folder has too many files');
    if (files.reduce((size, file) => size + file.size, 0) > MAX_UNPACKED_BYTES) {
      throw new BadRequestError('The folder is too large');
    }
    const entries: Record<string, Uint8Array> = {};
    for (const [index, file] of files.entries()) {
      entries[validatePath(paths[index] ?? '').join('/')] = new Uint8Array(
        await file.arrayBuffer(),
      );
    }
    const moduleFiles = moduleFolder(entries);
    const manifest = parseManifestFile(moduleFiles.get('module.json'));
    const name = paths[0]?.split('/')[0] || manifest.id;
    return this.keep(
      await stageFiles({
        manifest,
        source: UPLOAD_PREFIX + name,
        files: neededFiles(moduleFiles, manifest),
      }),
    );
  }

  private static keep(staged: Staged): ModuleDownload {
    const downloadId = crypto.randomUUID();
    const expires = setTimeout(() => void this.discard([downloadId]), DOWNLOAD_TTL_MS);
    downloads.set(downloadId, { ...staged, expires });
    const { id, title, version, description } = staged.manifest;
    return { downloadId, id, title, version, description };
  }

  static async discard(downloadIds: string[]): Promise<void> {
    for (const download of downloadIds.map((id) => this.claim(id))) {
      if (download?.dir) await rm(download.dir, { recursive: true, force: true });
    }
  }

  static take(downloadIds: string[]): Staged[] {
    if (!downloadIds.every((id) => downloads.has(id))) {
      throw new BadRequestError('The download expired. Add the module again.');
    }
    return downloadIds.flatMap((id) => this.claim(id) ?? []);
  }

  private static claim(downloadId: string): Staged | undefined {
    const download = downloads.get(downloadId);
    if (!download) return undefined;
    downloads.delete(downloadId);
    clearTimeout(download.expires);
    return download;
  }

  static commit(roomId: string, staged: Staged): Promise<RoomModuleDTO> {
    return inStore(async () => {
      if (staged.dir && staged.files) {
        const target = STORAGE.getModuleFilesDir(staged.files);
        if (await stat(target).catch(() => null)) {
          await rm(staged.dir, { recursive: true, force: true });
        } else {
          await mkdir(dirname(target), { recursive: true });
          await rename(staged.dir, target);
        }
      }

      const previous = getRow(roomId, staged.manifest.id);
      // An upload over a linked module keeps its link, so it can still be updated from there.
      const keepsLink =
        staged.source.startsWith(UPLOAD_PREFIX) &&
        previous !== null &&
        !previous.source.startsWith(UPLOAD_PREFIX) &&
        folderOf(previous.source) === null;
      const row: Row = {
        install_id: crypto.randomUUID(),
        module_id: staged.manifest.id,
        source: keepsLink ? previous.source : staged.source,
        manifest: JSON.stringify(staged.manifest),
        files: staged.files,
        enabled: previous?.enabled ?? 1,
      };
      db.transaction(() => {
        db.query(`DELETE FROM room_module WHERE room_id = $roomId AND module_id = $moduleId`).run({
          $roomId: roomId,
          $moduleId: row.module_id,
        });
        db.query(
          `INSERT INTO room_module (install_id, room_id, module_id, source, manifest, files, enabled)
           VALUES ($installId, $roomId, $moduleId, $source, $manifest, $files, $enabled)`,
        ).run({
          $installId: row.install_id,
          $roomId: roomId,
          $moduleId: row.module_id,
          $source: row.source,
          $manifest: row.manifest,
          $files: row.files,
          $enabled: row.enabled,
        });
      })();
      if (previous) await releaseFiles(previous.files);
      return toDTO(roomId, row);
    });
  }

  static async install(roomId: string, input: RoomModuleSource): Promise<RoomModuleDTO> {
    return this.commit(roomId, await this.stage(input));
  }

  static async apply(roomId: string, changes: RoomModuleChanges): Promise<RoomModuleDTO[]> {
    const staged = this.take(changes.install);
    for (const module of staged) await this.commit(roomId, module);
    const installed = new Set(staged.map((module) => module.manifest.id));
    for (const moduleId of changes.remove) {
      if (!installed.has(moduleId) && this.has(roomId, moduleId)) {
        await this.remove(roomId, moduleId);
      }
    }
    for (const [moduleId, enabled] of Object.entries(changes.enabled ?? {})) {
      db.query(
        `UPDATE room_module SET enabled = $enabled WHERE room_id = $roomId AND module_id = $moduleId`,
      ).run({ $enabled: enabled ? 1 : 0, $roomId: roomId, $moduleId: moduleId });
    }
    return this.list(roomId);
  }

  static async checkUpdate(roomId: string, moduleId: string): Promise<ModuleDownload | null> {
    const row = getRow(roomId, moduleId);
    if (!row) throw new ResourceNotFoundError('Module not found');
    if (row.source.startsWith(UPLOAD_PREFIX)) {
      throw new BadRequestError('Upload the folder again to update it');
    }
    const installed = parseManifest(JSON.parse(row.manifest));
    const folder = folderOf(row.source);
    const staged = await this.stage(folder === null ? { url: row.source } : { folder });
    const unchanged =
      staged.files === null
        ? staged.manifest.version === installed.version
        : staged.files === row.files;
    if (unchanged || staged.manifest.id !== moduleId) {
      if (staged.dir) await rm(staged.dir, { recursive: true, force: true });
      if (unchanged) return null;
      throw new BadRequestError(`The link now holds the module "${staged.manifest.id}"`);
    }
    return this.keep(staged);
  }

  static remove(roomId: string, moduleId: string): Promise<void> {
    return inStore(async () => {
      const row = getRow(roomId, moduleId);
      if (!row) throw new ResourceNotFoundError('Module not found');
      db.query(`DELETE FROM room_module WHERE install_id = $installId`).run({
        $installId: row.install_id,
      });
      await releaseFiles(row.files);
    });
  }

  static removeAll(roomId: string): Promise<void> {
    return inStore(async () => {
      const rows = db
        .query<{ files: string | null }, { $roomId: string }>(
          `DELETE FROM room_module WHERE room_id = $roomId RETURNING files`,
        )
        .all({ $roomId: roomId });
      for (const { files } of rows) await releaseFiles(files);
    });
  }

  static list(roomId: string): RoomModuleDTO[] {
    return db
      .query<Row, { $roomId: string }>(
        `SELECT install_id, module_id, source, manifest, files, enabled FROM room_module
         WHERE room_id = $roomId ORDER BY installed_at`,
      )
      .all({ $roomId: roomId })
      .map((row) => toDTO(roomId, row));
  }

  static has(roomId: string, moduleId: string): boolean {
    return getRow(roomId, moduleId) !== null;
  }

  static isEnabled(roomId: string, moduleId: string): boolean {
    return getRow(roomId, moduleId)?.enabled === 1;
  }

  static known(): KnownModule[] {
    return KNOWN_MODULES;
  }
}

const notFound = () => new Response('Not found', { status: 404 });
const isFile = async (path: string) => (await stat(path).catch(() => null))?.isFile() ?? false;

/** Public, like any script: modules hold no secrets, and the URL changes with every install. */
export async function serveModuleFile(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const [roomId = '', installId = '', ...rest] = new URL(request.url).pathname.split('/').slice(3);
  const row = db
    .query<{ source: string; files: string | null }, { $roomId: string; $installId: string }>(
      `SELECT source, files FROM room_module WHERE room_id = $roomId AND install_id = $installId`,
    )
    .get({ $roomId: roomId, $installId: installId });
  if (!row) return notFound();

  try {
    const linked = folderOf(row.source);
    const dir = linked ?? (row.files && STORAGE.getModuleFilesDir(row.files));
    if (!dir) return notFound();
    const root = await realpath(dir);
    const file = await realpath(resolveWithin(root, rest.map(decodeURIComponent).join('/')));
    if (!isWithin(file, root) || !(await isFile(file))) return notFound();

    const content = Bun.file(file);
    return new Response(request.method === 'HEAD' ? null : content, {
      headers: {
        'content-type': content.type,
        'x-content-type-options': 'nosniff',
        // An install never changes (the next gets a new URL); a linked folder does while developing.
        'cache-control': linked === null ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    });
  } catch {
    return notFound();
  }
}
