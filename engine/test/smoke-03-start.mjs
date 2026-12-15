import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withEngine } from './engine-03-process.mjs';
import { checkNative } from './native-03-checks.mjs';

const bundled = process.argv.includes('--bundle');
const market = process.argv.includes('--market');
const engine = fileURLToPath(new URL(bundled ? '../../app/build/nodejs-project/' : '../', import.meta.url));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-03-smoke-'));
try {
  await withEngine({ engine, dir, bundled }, auth => checkNative({ ...auth, dir, engine, market }));
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
