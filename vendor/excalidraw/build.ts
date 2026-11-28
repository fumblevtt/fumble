import { $ } from 'bun';
import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

type Upstream = { repository: string; commit: string; packages: string[] };
type PackageJson = Record<string, unknown> & {
  name: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
};

const here = import.meta.dir;
const upstream: Upstream = await Bun.file(join(here, 'upstream.json')).json();
// Outside the repo: upstream's esbuild setup misresolves modules on some file systems (ntfs3).
const source = join(
  process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'),
  'fumblevtt',
  'excalidraw-source',
);
const output = join(here, 'packages');
const stampFile = join(output, '.build-stamp');

const PUBLISHED_FIELDS = [
  'name',
  'version',
  'description',
  'license',
  'type',
  'main',
  'module',
  'types',
  'exports',
  'files',
  'dependencies',
  'peerDependencies',
];

async function patches() {
  const dir = join(here, 'patches');
  return (await readdir(dir))
    .filter((name) => name.endsWith('.patch'))
    .sort()
    .map((name) => join(dir, name));
}

async function fingerprint() {
  const hasher = new Bun.CryptoHasher('sha256');
  for (const file of [join(here, 'upstream.json'), import.meta.path, ...(await patches())]) {
    hasher.update(await Bun.file(file).text());
  }
  return hasher.digest('hex');
}

async function isBuilt(stamp: string) {
  const stampText = await Bun.file(stampFile)
    .text()
    .catch(() => null);
  if (stampText?.trim() !== stamp) return false;
  for (const dir of upstream.packages) {
    if (!(await Bun.file(join(output, dir, 'package.json')).exists())) return false;
    if (!(await readdir(join(output, dir, 'dist')).catch(() => null))) return false;
  }
  return true;
}

async function checkout() {
  if (!(await Bun.file(join(source, '.git/HEAD')).exists())) {
    await mkdir(source, { recursive: true });
    await $`git clone --filter=blob:none --no-checkout ${upstream.repository} ${source}`;
  }
  const known = await $`git -C ${source} cat-file -e ${upstream.commit}^{commit}`.nothrow().quiet();
  if (known.exitCode !== 0) await $`git -C ${source} fetch origin ${upstream.commit}`;
  await $`git -C ${source} checkout --quiet --force --detach ${upstream.commit}`;
  await $`git -C ${source} clean -fdq`;
  for (const patch of await patches()) {
    await $`git -C ${source} apply --whitespace=nowarn ${patch}`;
  }
}

async function buildPackage(dir: string) {
  const cwd = join(source, 'packages', dir);
  const manifest: PackageJson = await Bun.file(join(cwd, 'package.json')).json();
  const script = /node (\S+\.js)/.exec(manifest.scripts?.['build:esm'] ?? '')?.[1];
  if (!script) throw new Error(`No build script in ${manifest.name}'s build:esm`);
  await rm(join(cwd, 'dist'), { recursive: true, force: true });
  await rm(join(cwd, 'types'), { recursive: true, force: true });
  await $`bun ${script}`.cwd(cwd);
  await $`bun ${join(source, 'node_modules/typescript/bin/tsc')}`.cwd(cwd);
  return manifest;
}

// Upstream bundles import undeclared internal packages, even cyclically, so each depends on all.
function publishedManifest(manifest: PackageJson, internal: Set<string>) {
  const published: Record<string, unknown> = { private: true };
  for (const field of PUBLISHED_FIELDS) {
    if (manifest[field] !== undefined) published[field] = manifest[field];
  }
  const dependencies = Object.entries(manifest.dependencies ?? {}).map(([name, version]) => [
    name,
    internal.has(name) ? 'workspace:*' : version,
  ]);
  published.dependencies = Object.fromEntries([
    ...[...internal].filter((name) => name !== manifest.name).map((name) => [name, 'workspace:*']),
    ...dependencies,
  ]);
  return published;
}

async function build(stamp: string) {
  await checkout();
  await $`bun install --ignore-scripts`.cwd(source).env({
    ...process.env,
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1',
  });

  const manifests = new Map<string, PackageJson>();
  for (const dir of upstream.packages) manifests.set(dir, await buildPackage(dir));
  const internal = new Set([...manifests.values()].map((manifest) => manifest.name));

  for (const [dir, manifest] of manifests) {
    const target = join(output, dir);
    await rm(join(target, 'dist'), { recursive: true, force: true });
    await cp(join(source, 'packages', dir, 'dist'), join(target, 'dist'), { recursive: true });
    await cp(join(source, 'LICENSE'), join(target, 'LICENSE'));
    await Bun.write(
      join(target, 'package.json'),
      `${JSON.stringify(publishedManifest(manifest, internal), null, 2)}\n`,
    );
  }
  await Bun.write(stampFile, `${stamp}\n`);
}

const stamp = await fingerprint();
if (process.argv.includes('--if-needed') && (await isBuilt(stamp))) {
  console.log('Excalidraw is up to date.');
} else {
  await build(stamp);
  console.log(
    `Built Excalidraw ${upstream.commit.slice(0, 7)} with ${(await patches()).length} patch(es).`,
  );
}
