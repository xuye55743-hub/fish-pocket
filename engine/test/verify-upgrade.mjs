// Verify that the installed official Harness graph is not mixing old protocols.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const target = '0.3.0-rc.2';
const lock = JSON.parse(fs.readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const packages = Object.entries(lock.packages ?? {}).filter(([name]) => /(?:^|\/)node_modules\/@deepseek-ai\/dsh(?:-|$)/.test(name));
assert.ok(packages.length > 1, 'missing DSH dependency graph');
const mixed = packages.filter(([, value]) => value.version !== target);
console.log('Official DSH package instances:', packages.length);
assert.deepEqual(mixed.map(([name,value]) => [name,value.version]), [], 'mixed DSH runtime versions; resolve plugin dependencies before packaging');
console.log('DSH dependency versions consistent:', target);
