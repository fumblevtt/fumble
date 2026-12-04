import { describe, expect, test } from 'bun:test';
import {
  addModule,
  downloadIds,
  emptyModuleSelection,
  moduleChanges,
  moduleRows,
  moduleUpload,
  readUpload,
  toggleModule,
  uploadModuleChanges,
} from './moduleSelection';

const installed = [
  {
    moduleId: 'dg',
    enabled: true,
    title: 'Delta Green',
    version: '1.0.0',
    url: 'https://github.com/owner/dg',
    folder: null,
    uploaded: null,
  },
];
const known = [
  { id: 'dg', title: 'Delta Green', url: 'https://github.com/owner/dg' },
  { id: 'coc', title: 'Call of Cthulhu', url: 'https://github.com/owner/coc' },
];
const download = (id: string, downloadId: string) => ({
  downloadId,
  id,
  title: id.toUpperCase(),
  version: '2.0.0',
  source: { url: `https://github.com/x/${id}` },
});
const picked = (files: Record<string, string>) => ({
  paths: Object.keys(files),
  files: Object.entries(files).map(([path, text]) => new File([text], path)),
});
const noUploads = () => Promise.reject(new Error('nothing to upload'));

describe('moduleRows', () => {
  test('lists installed, downloaded and known modules once, by title; installed and added start checked', () => {
    const selection = addModule(emptyModuleSelection, download('y', 'd1'));
    const rows = moduleRows(installed, known, selection);

    expect(rows.map((row) => [row.key, row.title, row.installed, row.checked])).toEqual([
      ['coc', 'Call of Cthulhu', false, false],
      ['dg', 'Delta Green', true, true],
      ['y', 'Y', false, true],
    ]);
    expect(moduleChanges(rows).install).toEqual(['d1']);
  });

  test('a module added with an installed id replaces it; a known one takes its row', () => {
    let selection = addModule(emptyModuleSelection, download('coc', 'd1'));
    selection = addModule(selection, download('dg', 'd2'));
    const rows = moduleRows(installed, known, selection);

    expect(rows.map((row) => [row.key, row.version, row.installed, row.downloadId])).toEqual([
      ['coc', '2.0.0', false, 'd1'],
      ['dg', '2.0.0', true, 'd2'],
    ]);
    expect(moduleChanges(rows).install).toEqual(['d1', 'd2']);
    expect(downloadIds(selection)).toEqual(['d1', 'd2']);
  });
});

describe('moduleChanges', () => {
  test('installs checked downloads, uploads picked folders, disables unchecked modules', async () => {
    const folder = picked({ 'sheet/module.json': '{}' });
    let selection = addModule(emptyModuleSelection, download('coc', 'd1'));
    selection = addModule(selection, {
      id: 'up',
      title: 'Up',
      version: '1.0.0',
      source: {},
      uploaded: 'sheet',
      upload: folder,
    });
    selection = toggleModule(selection, 'dg', false);
    const changes = moduleChanges(moduleRows(installed, known, selection));
    const uploads: string[][] = [];

    expect(
      await uploadModuleChanges(changes, async (_files, paths) => {
        uploads.push(paths);
        return { downloadId: 'u1', id: 'up', title: 'Up', version: '1.0.0' };
      }),
    ).toEqual({ install: ['d1', 'u1'], remove: [], enabled: { dg: false } });
    expect(uploads).toEqual([['sheet/module.json']]);
    // A picked folder has no download to discard: it was never uploaded.
    expect(downloadIds(selection)).toEqual(['d1']);
  });

  test('a disabled module starts unchecked, and checking it enables it', () => {
    const disabled = installed.map((module) => ({ ...module, enabled: false }));
    expect(moduleChanges(moduleRows(disabled, known, emptyModuleSelection)).enabled).toEqual({});
    const checked = toggleModule(emptyModuleSelection, 'dg', true);
    expect(moduleChanges(moduleRows(disabled, known, checked)).enabled).toEqual({ dg: true });
  });

  test('an unchecked download is not installed', async () => {
    const added = addModule(emptyModuleSelection, download('y', 'd1'));
    const changes = moduleChanges(moduleRows(installed, known, toggleModule(added, 'y', false)));
    expect(await uploadModuleChanges(changes, noUploads)).toEqual({
      install: [],
      remove: [],
      enabled: {},
    });
  });
});

describe('moduleUpload', () => {
  test('takes the folder of the shallowest module.json, without dependencies', () => {
    const files = [
      'sheet/README.md',
      'sheet/node_modules/x/module.json',
      'sheet/pkg/module.json',
      'sheet/pkg/dist/index.js',
      'sheet/pkg/deep/module.json',
    ].map((path) => ({ path, file: new File([path], path) }));

    expect(moduleUpload(files)?.paths).toEqual([
      'sheet/pkg/module.json',
      'sheet/pkg/dist/index.js',
      'sheet/pkg/deep/module.json',
    ]);
    expect(moduleUpload(files.slice(0, 1))).toBeNull();
  });
});

describe('readUpload', () => {
  const manifest = {
    id: 'dg',
    title: 'Delta Green',
    version: '1.0.0',
    esmodule: 'dist/index.js',
    styles: ['dist/index.css'],
    languages: [{ lang: 'de', path: 'lang/de.json' }],
  };

  test('reads the module.json and checks that the files it names were picked', async () => {
    const all = {
      'sheet/module.json': JSON.stringify(manifest),
      'sheet/dist/index.js': '',
      'sheet/dist/index.css': '',
      'sheet/lang/de.json': '{}',
    };
    expect(await readUpload(picked(all))).toMatchObject({
      module: { id: 'dg', title: 'Delta Green', version: '1.0.0' },
    });

    const { 'sheet/dist/index.css': _css, ...withoutStyles } = all;
    expect(await readUpload(picked(withoutStyles))).toEqual({
      error: 'missing',
      files: ['dist/index.css'],
    });
  });

  test('uploads only what the module needs, not its sources', async () => {
    const read = await readUpload(
      picked({
        'sheet/module.json': JSON.stringify(manifest),
        'sheet/dist/index.js': '',
        'sheet/dist/chunk.js': '',
        'sheet/dist/index.css': '',
        'sheet/lang/de.json': '{}',
        'sheet/lang/draft.txt': '',
        'sheet/src/index.tsx': '',
        'sheet/package.json': '{}',
      }),
    );
    expect('upload' in read && read.upload.paths).toEqual([
      'sheet/module.json',
      'sheet/dist/index.js',
      'sheet/dist/chunk.js',
      'sheet/dist/index.css',
      'sheet/lang/de.json',
    ]);
  });

  test('rejects a module.json that is not JSON or lacks what the server needs', async () => {
    expect(await readUpload(picked({ 'module.json': '{' }))).toEqual({ error: 'invalid' });
    const noEntry = { ...manifest, esmodule: undefined };
    expect(await readUpload(picked({ 'module.json': JSON.stringify(noEntry) }))).toEqual({
      error: 'invalid',
    });
    const badId = { ...manifest, id: '../x' };
    expect(await readUpload(picked({ 'module.json': JSON.stringify(badId) }))).toEqual({
      error: 'invalid',
    });
  });
});
