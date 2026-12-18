import { join } from 'node:path';

// `bun --filter` swallows Ctrl+C on Windows, so the packages' dev servers are spawned directly.
const packages = process.argv.length > 2 ? process.argv.slice(2) : ['client', 'server'];

const processes = packages.map((pkg) =>
  Bun.spawn(['bun', 'run', 'dev'], {
    cwd: join(import.meta.dirname, '../packages', pkg),
    stdio: ['inherit', 'inherit', 'inherit'],
  }),
);

const exitCodes = await Promise.all(processes.map((child) => child.exited));
process.exit(Math.max(...exitCodes));
