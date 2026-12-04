import type {
  KnownModule,
  ModuleChanges,
  ModuleDownload,
  ModuleSource,
  RoomModule,
} from '@client/api/modules';

export type PendingUpload = { files: File[]; paths: string[] };

type ModuleInfo = Omit<ModuleDownload, 'downloadId'>;

export type AddedModule = ModuleInfo & { source: ModuleSource; uploaded?: string } & (
    { downloadId: string } | { upload: PendingUpload }
  );

export type ModuleSelection = { toggled: Record<string, boolean>; added: AddedModule[] };

export const emptyModuleSelection: ModuleSelection = { toggled: {}, added: [] };

export type ModuleRow = {
  key: string;
  title: string;
  version?: string;
  description?: string;
  source: ModuleSource;
  uploaded?: string;
  installed: boolean;
  enabled: boolean;
  installedVersion?: string;
  downloadId?: string;
  upload?: PendingUpload;
  checked: boolean;
};

type InstalledModule = Pick<
  RoomModule,
  'moduleId' | 'enabled' | 'title' | 'version' | 'description' | 'url' | 'folder' | 'uploaded'
>;

export const sourceText = (source: ModuleSource) => source.url ?? source.folder ?? '';

const installedSource = ({ url, folder }: InstalledModule): ModuleSource =>
  url ? { url } : folder ? { folder } : {};

export function moduleRows(
  installed: InstalledModule[],
  known: KnownModule[],
  selection: ModuleSelection,
): ModuleRow[] {
  const added = new Map(selection.added.map((module) => [module.id, module]));
  const installedIds = new Set(installed.map((module) => module.moduleId));
  const addedRow = (module: AddedModule, replaced?: InstalledModule) => ({
    key: module.id,
    title: module.title,
    version: module.version,
    description: module.description,
    // The latest module added with an id counts; it replaces an installed one when saved.
    source: module.source,
    uploaded: module.uploaded,
    installed: !!replaced,
    enabled: !!replaced?.enabled,
    installedVersion: replaced?.version,
    ...('downloadId' in module ? { downloadId: module.downloadId } : { upload: module.upload }),
  });
  const rows: Omit<ModuleRow, 'checked'>[] = [
    ...installed.map((module) => {
      const replacement = added.get(module.moduleId);
      if (replacement) return addedRow(replacement, module);
      return {
        key: module.moduleId,
        title: module.title,
        version: module.version,
        description: module.description,
        source: installedSource(module),
        uploaded: module.uploaded ?? undefined,
        installed: true,
        enabled: module.enabled,
      };
    }),
    ...[...added.values()]
      .filter((module) => !installedIds.has(module.id))
      .map((module) => addedRow(module)),
    ...known
      .filter((module) => !installedIds.has(module.id) && !added.has(module.id))
      .map((module) => ({
        key: module.id,
        title: module.title,
        description: module.description,
        source: { url: module.url },
        installed: false,
        enabled: false,
      })),
  ];
  return rows
    .toSorted((a, b) => a.title.localeCompare(b.title) || a.key.localeCompare(b.key))
    .map((row) => ({ ...row, checked: selection.toggled[row.key] ?? row.enabled }));
}

export const addModule = (selection: ModuleSelection, module: AddedModule): ModuleSelection => ({
  toggled: { ...selection.toggled, [module.id]: true },
  added: [...selection.added, module],
});

export const toggleModule = (
  selection: ModuleSelection,
  key: string,
  checked: boolean,
): ModuleSelection => ({ ...selection, toggled: { ...selection.toggled, [key]: checked } });

type Changes = { install: string[]; upload: PendingUpload[]; enabled: Record<string, boolean> };

export function moduleChanges(rows: ModuleRow[]): Changes {
  const checked = rows.filter((row) => row.checked);
  return {
    install: checked.flatMap((row) => (row.downloadId ? [row.downloadId] : [])),
    upload: checked.flatMap((row) => (row.upload ? [row.upload] : [])),
    enabled: Object.fromEntries(
      rows
        .filter((row) => row.installed && row.checked !== row.enabled)
        .map((row) => [row.key, row.checked]),
    ),
  };
}

export const hasModuleChanges = (changes: Changes) =>
  changes.install.length > 0 ||
  changes.upload.length > 0 ||
  Object.keys(changes.enabled).length > 0;

// shortcut: when one upload fails, those done wait unused until the server discards them.
export async function uploadModuleChanges(
  changes: Changes,
  upload: (files: File[], paths: string[]) => Promise<ModuleDownload>,
): Promise<ModuleChanges> {
  const uploaded = await Promise.all(
    changes.upload.map(({ files, paths }) => upload(files, paths)),
  );
  return {
    install: [...changes.install, ...uploaded.map((module) => module.downloadId)],
    remove: [],
    enabled: changes.enabled,
  };
}

/** Every download, to discard those not installed; installed ones are skipped by the server. */
export const downloadIds = (selection: ModuleSelection) =>
  selection.added.flatMap((module) => ('downloadId' in module ? [module.downloadId] : []));

const SKIPPED = new Set(['node_modules', '.git']);

export function moduleUpload(files: { path: string; file: File }[]): PendingUpload | null {
  const usable = files.filter(({ path }) => !path.split('/').some((part) => SKIPPED.has(part)));
  const manifest = usable
    .map(({ path }) => path)
    .filter((path) => path === 'module.json' || path.endsWith('/module.json'))
    .toSorted((a, b) => a.split('/').length - b.split('/').length)[0];
  if (manifest === undefined) return null;
  const root = manifest.slice(0, -'module.json'.length);
  const picked = usable.filter(({ path }) => path.startsWith(root));
  return { files: picked.map(({ file }) => file), paths: picked.map(({ path }) => path) };
}

const MODULE_ID = /^[A-Za-z0-9._-]+$/;
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

const inFolder = (root: string, file: string) => root + file.replace(/^(\.\/)+/, '');

const loadedFolder = (root: string, file: string) => {
  const path = inFolder(root, file);
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  return folder.length > root.length ? folder : null;
};

export async function readUpload(
  upload: PendingUpload,
): Promise<
  | { module: ModuleInfo; upload: PendingUpload }
  | { error: 'invalid' }
  | { error: 'missing'; files: string[] }
> {
  const index = upload.paths.findIndex(
    (path) => path === 'module.json' || path.endsWith('/module.json'),
  );
  const manifestPath = upload.paths[index] ?? '';
  const root = manifestPath.slice(0, -'module.json'.length);
  let raw: unknown;
  try {
    raw = JSON.parse((await upload.files[index]?.text()) ?? '');
  } catch {
    return { error: 'invalid' };
  }
  // Checks module.json as the server will, so what is wrong shows at once, not when saving.
  if (typeof raw !== 'object' || raw === null) return { error: 'invalid' };
  const manifest: Record<string, unknown> = { ...raw };
  const { id, title, version, description, esmodule } = manifest;
  if (!isText(id) || !MODULE_ID.test(id) || !isText(title) || !isText(version)) {
    return { error: 'invalid' };
  }
  if (!isText(esmodule)) return { error: 'invalid' };

  const styles = Array.isArray(manifest.styles) ? manifest.styles.filter(isText) : [];
  const languages = Array.isArray(manifest.languages) ? manifest.languages : [];
  const languagePaths = languages.flatMap((language: unknown) =>
    typeof language === 'object' && language !== null && 'path' in language && isText(language.path)
      ? [language.path]
      : [],
  );
  const named = [esmodule, ...styles, ...languagePaths];
  const picked = new Set(upload.paths);
  const missing = named.filter((file) => !picked.has(inFolder(root, file)));
  if (missing.length) return { error: 'missing', files: missing };

  const needed = new Set([manifestPath, ...named.map((file) => inFolder(root, file))]);
  const folders = [esmodule, ...styles].flatMap((file) => loadedFolder(root, file) ?? []);
  const kept = upload.paths.flatMap((path, at) =>
    needed.has(path) || folders.some((folder) => path.startsWith(folder)) ? [at] : [],
  );
  return {
    module: { id, title, version, ...(isText(description) ? { description } : {}) },
    upload: {
      files: kept.flatMap((at) => upload.files[at] ?? []),
      paths: kept.flatMap((at) => upload.paths[at] ?? []),
    },
  };
}
