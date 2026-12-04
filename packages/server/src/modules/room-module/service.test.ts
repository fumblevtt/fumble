import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { BadRequestError } from '@server/exceptions';
import { cleanupTestStorage, createRoomFixture, getTestDatabase } from '@server/test/helpers';
import { strToU8, zipSync } from 'fflate';
import { STORAGE } from '@server/config/storage';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  githubArchive,
  neededFiles,
  RoomModuleService,
  serveModuleFile,
  unpackModule,
} from './service';

const db = getTestDatabase();

const manifest = {
  id: 'dg',
  title: 'Delta Green',
  version: '1.0.0',
  esmodule: 'dist/index.js',
  languages: [{ lang: 'de', name: 'Deutsch', path: 'lang/de.json' }],
};

const githubZip = (version = manifest.version) =>
  zipSync({
    'sheets-main/README.md': strToU8('# Sheets'),
    'sheets-main/packages/delta-green/module.json': strToU8(
      JSON.stringify({ ...manifest, version }),
    ),
    'sheets-main/packages/delta-green/dist/index.js': strToU8('export default 1;'),
    'sheets-main/packages/other/deep/module.json': strToU8(
      JSON.stringify({ ...manifest, id: 'x' }),
    ),
  });

let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | undefined;
afterEach(() => {
  fetchSpy?.mockRestore();
  cleanupTestStorage();
});

function fakeGitHub(
  requests: string[],
  zip: Uint8Array,
  redirectTo = 'https://codeload.github.com/x',
) {
  const fake = async (input: Parameters<typeof fetch>[0]) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    requests.push(url);
    if (url.startsWith('https://github.com/')) {
      return new Response(null, { status: 302, headers: { location: redirectTo } });
    }
    return new Response(zip.slice());
  };
  fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(fake, { preconnect: fetch.preconnect }),
  );
}

describe('githubArchive', () => {
  test('turns GitHub links into archive downloads', () => {
    const base = 'https://github.com/owner/repo';
    expect(githubArchive(base)).toEqual({ zipUrl: `${base}/archive/HEAD.zip`, folder: '' });
    expect(githubArchive(`${base}.git`).zipUrl).toBe(`${base}/archive/HEAD.zip`);
    expect(githubArchive(`${base}/tree/v1.0/packages/delta-green`)).toEqual({
      zipUrl: `${base}/archive/v1.0.zip`,
      folder: 'packages/delta-green',
    });
    expect(githubArchive(`${base}/releases/tag/v2`).zipUrl).toBe(
      `${base}/archive/refs/tags/v2.zip`,
    );
    expect(githubArchive(`${base}/releases/download/v2/sheet.zip`).zipUrl).toBe(
      `${base}/releases/download/v2/sheet.zip`,
    );
  });

  test('accepts only GitHub links', () => {
    for (const link of [
      'owner/repo',
      'http://github.com/owner/repo',
      'https://evil.example/owner/repo',
      'https://github.com/owner',
      'https://github.com/owner/repo/tree/main/../../x',
      'https://github.com/owner/repo/issues',
    ]) {
      expect(() => githubArchive(link)).toThrow(BadRequestError);
    }
  });
});

describe('unpackModule', () => {
  test('takes the folder of the shallowest module.json, or the one asked for', () => {
    expect([...unpackModule(githubZip()).keys()].toSorted()).toEqual([
      'dist/index.js',
      'module.json',
    ]);
    expect([...unpackModule(githubZip(), 'other/deep').keys()]).toEqual(['module.json']);
  });

  test('rejects archives without a module, and entries escaping it', () => {
    expect(() => unpackModule(zipSync({ 'a.txt': strToU8('a') }))).toThrow(BadRequestError);
    expect(() => unpackModule(strToU8('not a zip'))).toThrow(BadRequestError);
    expect(() =>
      unpackModule(zipSync({ 'module.json': strToU8('{}'), 'x/../../evil.js': strToU8('bad') })),
    ).toThrow(BadRequestError);
  });
});

const SHEETS = 'https://github.com/owner/sheets/tree/main/packages/delta-green';

describe('RoomModuleService', () => {
  const serve = (path: string) => serveModuleFile(new Request(`http://localhost${path}`));

  test('downloads a module from its GitHub link and serves it from the room', async () => {
    const requests: string[] = [];
    fakeGitHub(requests, githubZip());
    const { roomId } = createRoomFixture(db);
    const url = 'https://github.com/owner/sheets/tree/main/packages/delta-green';
    const dto = await RoomModuleService.install(roomId, { url });
    expect(requests).toEqual([
      'https://github.com/owner/sheets/archive/main.zip',
      'https://codeload.github.com/x',
    ]);
    expect(dto).toMatchObject({
      moduleId: 'dg',
      url,
      folder: null,
      title: 'Delta Green',
      esmodule: `/api/modules/${roomId}/${dto.installId}/dist/index.js`,
      languages: [{ lang: 'de', path: `/api/modules/${roomId}/${dto.installId}/lang/de.json` }],
    });
    expect(RoomModuleService.list(roomId)).toEqual([dto]);

    const response = await serve(dto.esmodule);
    expect(await response.text()).toBe('export default 1;');
    expect(response.headers.get('cache-control')).toContain('immutable');
    expect(
      (await serve(`/api/modules/${roomId}/${dto.installId}/${encodeURIComponent('../x')}`)).status,
    ).toBe(404);
  });

  test('always downloads when checking; a new version is installed when applied', async () => {
    const requests: string[] = [];
    fakeGitHub(requests, githubZip());
    const { roomId } = createRoomFixture(db);
    const url = 'https://github.com/owner/sheets/tree/main/packages/delta-green';
    const first = await RoomModuleService.install(roomId, { url });

    requests.length = 0;
    expect(await RoomModuleService.checkUpdate(roomId, 'dg')).toBeNull();
    // Never a cached module.json: the archive itself, as installing downloads it.
    expect(requests).toEqual([
      'https://github.com/owner/sheets/archive/main.zip',
      'https://codeload.github.com/x',
    ]);

    fakeGitHub(requests, githubZip('2.0.0'));
    const update = await RoomModuleService.checkUpdate(roomId, 'dg');
    expect(update).toMatchObject({ id: 'dg', version: '2.0.0' });
    expect(RoomModuleService.list(roomId)).toEqual([first]);

    const [second] = await RoomModuleService.apply(roomId, {
      install: [update?.downloadId ?? ''],
      remove: [],
    });
    if (!second) throw new Error('Missing updated module');
    expect(second.version).toBe('2.0.0');
    expect(second.installId).not.toBe(first.installId);
    expect(RoomModuleService.list(roomId).map((module) => module.installId)).toEqual([
      second.installId,
    ]);
    // An old install's URL stops working once replaced.
    expect((await serve(first.esmodule)).status).toBe(404);

    await RoomModuleService.remove(roomId, 'dg');
    expect(RoomModuleService.has(roomId, 'dg')).toBe(false);
    expect((await serve(second.esmodule)).status).toBe(404);
  });

  test('applies downloads and removals together, and nothing for a missing download', async () => {
    fakeGitHub([], githubZip());
    const { roomId } = createRoomFixture(db);
    const dir = mkdtempSync(join(tmpdir(), 'fumblevtt-module-'));
    writeFileSync(join(dir, 'module.json'), JSON.stringify({ ...manifest, id: 'local' }));
    await RoomModuleService.install(roomId, { folder: dir });
    const { downloadId } = await RoomModuleService.download({ url: SHEETS });

    expect(() =>
      RoomModuleService.apply(roomId, { install: [downloadId, 'missing'], remove: ['local'] }),
    ).toThrow(BadRequestError);
    expect(RoomModuleService.list(roomId).map((module) => module.moduleId)).toEqual(['local']);

    const applied = await RoomModuleService.apply(roomId, {
      install: [downloadId],
      remove: ['local', 'gone'],
    });
    expect(applied.map((module) => module.moduleId)).toEqual(['dg']);
    expect(RoomModuleService.list(roomId)).toEqual(applied);
  });

  test('a disabled module stays installed, also when updated, until it is enabled', async () => {
    fakeGitHub([], githubZip());
    const { roomId } = createRoomFixture(db);
    await RoomModuleService.install(roomId, { url: SHEETS });
    const apply = (enabled: boolean) =>
      RoomModuleService.apply(roomId, { install: [], remove: [], enabled: { dg: enabled } });

    expect(await apply(false)).toMatchObject([{ moduleId: 'dg', enabled: false }]);
    expect(RoomModuleService.has(roomId, 'dg')).toBe(true);
    expect(RoomModuleService.isEnabled(roomId, 'dg')).toBe(false);
    expect(await RoomModuleService.install(roomId, { url: SHEETS })).toMatchObject({
      enabled: false,
    });

    expect(await apply(true)).toMatchObject([{ moduleId: 'dg', enabled: true }]);
    expect(RoomModuleService.isEnabled(roomId, 'dg')).toBe(true);
  });

  test('installs a download without downloading again, and discards one not installed', async () => {
    const requests: string[] = [];
    fakeGitHub(requests, githubZip());
    const { roomId } = createRoomFixture(db);
    const kept = await RoomModuleService.download({ url: SHEETS });
    const dropped = await RoomModuleService.download({ url: SHEETS });
    const pending = () => readdirSync(STORAGE.getModuleDownloadDir());
    expect(pending()).toHaveLength(2);

    await RoomModuleService.discard([dropped.downloadId, 'unknown']);
    expect(pending()).toHaveLength(1);

    requests.length = 0;
    await RoomModuleService.apply(roomId, { install: [kept.downloadId], remove: [] });
    expect(requests).toEqual([]);
    expect(pending()).toHaveLength(0);
    expect(() => RoomModuleService.take([kept.downloadId])).toThrow(BadRequestError);
  });

  test('keeps one copy of the same files for all rooms, until no room uses them', async () => {
    fakeGitHub([], githubZip());
    db.run('DELETE FROM room_module');
    const rooms = [createRoomFixture(db).roomId, createRoomFixture(db).roomId];
    const [, second] = await Promise.all(
      rooms.map((roomId) => RoomModuleService.install(roomId, { url: SHEETS })),
    );
    const copies = () => readdirSync(STORAGE.getModuleFilesDir('dg'));
    expect(copies()).toHaveLength(1);

    await RoomModuleService.remove(rooms[0] ?? '', 'dg');
    expect(copies()).toHaveLength(1);
    expect((await serve(second?.esmodule ?? '')).status).toBe(200);

    await RoomModuleService.removeAll(rooms[1] ?? '');
    expect(copies()).toHaveLength(0);
  });

  test('takes an uploaded folder like a download, which cannot be updated', async () => {
    const { roomId } = createRoomFixture(db);
    const file = (text: string) => new File([text], 'x');
    const download = await RoomModuleService.upload(
      [file(JSON.stringify(manifest)), file('export default 1;'), file('ignored')],
      JSON.stringify(['my-sheet/module.json', 'my-sheet/dist/index.js', 'README.md']),
    );
    expect(download).toMatchObject({ id: 'dg', title: 'Delta Green' });

    const [installed] = await RoomModuleService.apply(roomId, {
      install: [download.downloadId],
      remove: [],
    });
    expect(installed).toMatchObject({ url: null, folder: null, uploaded: 'my-sheet' });
    expect(await (await serve(installed?.esmodule ?? '')).text()).toBe('export default 1;');
    expect(
      await RoomModuleService.checkUpdate(roomId, 'dg').catch((error: unknown) => error),
    ).toBeInstanceOf(BadRequestError);
    expect(
      await RoomModuleService.upload([file('{}')], JSON.stringify(['../module.json'])).catch(
        (error: unknown) => error,
      ),
    ).toBeInstanceOf(BadRequestError);
  });

  test('keeps the link of a linked module when its folder is uploaded', async () => {
    fakeGitHub([], githubZip());
    const { roomId } = createRoomFixture(db);
    await RoomModuleService.install(roomId, { url: SHEETS });
    const file = (text: string) => new File([text], 'x');
    const download = await RoomModuleService.upload(
      [file(JSON.stringify({ ...manifest, version: '0.9.0' })), file('export default 2;')],
      JSON.stringify(['my-sheet/module.json', 'my-sheet/dist/index.js']),
    );
    const [installed] = await RoomModuleService.apply(roomId, {
      install: [download.downloadId],
      remove: [],
    });
    expect(installed).toMatchObject({ url: SHEETS, uploaded: null, version: '0.9.0' });
    expect(await RoomModuleService.checkUpdate(roomId, 'dg')).toMatchObject({ version: '1.0.0' });
  });

  test('keeps only the files a module needs', () => {
    const file = strToU8('x');
    const files = new Map([
      ['module.json', file],
      ['dist/index.js', file],
      ['dist/chunk-1.js', file],
      ['dist/index.css', file],
      ['lang/de.json', file],
      ['lang/notes.txt', file],
      ['src/index.tsx', file],
      ['package.json', file],
    ]);
    expect([...neededFiles(files, { ...manifest, styles: ['./dist/index.css'] }).keys()]).toEqual([
      'module.json',
      'dist/index.js',
      'dist/chunk-1.js',
      'dist/index.css',
      'lang/de.json',
    ]);
  });

  test('refuses redirects away from GitHub', async () => {
    fakeGitHub([], githubZip(), 'http://169.254.169.254/latest');
    const { roomId } = createRoomFixture(db);
    const install = RoomModuleService.install(roomId, { url: 'https://github.com/owner/repo' });
    expect(await install.catch((error: unknown) => error)).toBeInstanceOf(BadRequestError);
  });

  test('links folders on the server', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fumblevtt-module-'));
    writeFileSync(join(dir, 'module.json'), JSON.stringify(manifest));
    const { roomId } = createRoomFixture(db);

    const dto = await RoomModuleService.install(roomId, { folder: dir });
    expect(dto).toMatchObject({ url: null, folder: dir });
    expect(
      (await serve(`/api/modules/${roomId}/${dto.installId}/module.json`)).headers.get(
        'cache-control',
      ),
    ).toBe('no-cache');
  });
});
