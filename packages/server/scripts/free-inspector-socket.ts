import { rmSync } from 'node:fs';

const inspector = process.env.BUN_INSPECT;
if (inspector?.startsWith('ws+unix:')) rmSync(new URL(inspector).pathname, { force: true });
