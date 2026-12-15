// PTC's `run_code` starts a Node child over a `stdio.control` pipe (#171).
// iOS has no fork/exec: the child is a worker thread, and fd 7 is a duplex over
// its message port. These tests exercise that path end to end, including the
// real PTC bootstrap the preset ships.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Context } from '@deepseek-ai/cordis';
import IosSubprocessRuntime from '../plugins/subprocess-ios/index.mjs';

const require = createRequire(import.meta.url);

async function runtime() {
  const ctx = new Context();
  ctx.plugin(IosSubprocessRuntime);
  await ctx.inject(['subprocess'], () => {});
  await new Promise((r) => setTimeout(r, 10));
  return ctx.get('subprocess');
}

const waitFor = async (read, pattern, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pattern.test(read())) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};

/** A spawn that asks for PTC's control pipe; stdout/stderr are collected. */
const spec = (argv, cwd) => ({
  argv,
  cwd,
  graceMs: 100,
  stdio: {
    stdin: 'ignore',
    stdout: { maxBytes: 1 << 20 },
    stderr: { maxBytes: 1 << 20 },
    control: 'pipe',
  },
  env: { PATH: '/bin', HOME: cwd },
});

test('a control pipe is a duplex over the worker port', async () => {
  const sp = await runtime();
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-control-')));
  const script = path.join(dir, 'control.mjs');
  fs.writeFileSync(script, `
import net from 'node:net';
const channel = new net.Socket({ fd: 7, readable: true, writable: true, allowHalfOpen: true });
console.log('marker', process.env.DSH_SUBPROCESS_CONTROL);
channel.on('data', (chunk) => channel.write('echo:' + chunk));
channel.write('hello\\n');
`);
  const h = sp.spawn(spec([process.execPath, script], dir));
  try {
    assert.ok(h.control, 'control stream');

    let received = '';
    h.control.on('data', (chunk) => { received += chunk; });
    assert.ok(await waitFor(() => received, /^hello\n/), received);
    h.control.write('pong\n');
    assert.ok(await waitFor(() => received, /echo:pong\n/), received);
    assert.match(h.collected.stdout.readFrom(0).text, /marker pipe/);
  } finally {
    h.terminate();
    await h.done;
  }
});

// What Node 22 and 24 print for the same program on a real pipe at fd 7, once its other end closes.
test('a child on a control pipe gets its beforeExit when the pipe closes, once', async () => {
  const sp = await runtime();
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-leaving-')));
  const script = path.join(dir, 'leaving.mjs');
  fs.writeFileSync(script, `
import net from 'node:net';
const channel = new net.Socket({ fd: 7, readable: true, writable: true, allowHalfOpen: true });
channel.on('data', (chunk) => channel.write('echo:' + chunk));
channel.on('end', () => console.log('channel ended'));
channel.write('hello\\n');
process.on('beforeExit', () => console.log('bye'));
`);
  const h = sp.spawn(spec([process.execPath, script], dir));
  // A child that prints without end is stopped here.
  const timer = setTimeout(() => h.terminate(), 5000);
  try {
    let received = '';
    h.control.on('data', (chunk) => { received += chunk; });
    assert.ok(await waitFor(() => received, /^hello\n/), received);
    h.control.write('ping\n');
    assert.ok(await waitFor(() => received, /echo:ping\n/), received);
    // It has nothing else to do, and stays for the pipe.
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(h.collected.stdout.readFrom(0).text, '');
    h.control.end();
    assert.deepEqual(await h.done, { exitCode: 0, signal: null });
    assert.equal(h.collected.stdout.readFrom(0).text.slice(0, 200), 'channel ended\nbye\n');
  } finally {
    clearTimeout(timer);
    h.terminate();
    await h.done;
  }
});

test('the real PTC bootstrap starts and runs a program', async t => {
  const sp = await runtime();
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ptc-run-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bootstrap = require.resolve('@deepseek-ai/dsh-ptc-runtime-node/process');
  // What PTC's start() does: resolve launch.executable, which is process.execPath.
  const executable = await sp.resolveExecutable(process.execPath);
  const h = sp.spawn(spec([executable, '--max-old-space-size=512', '--experimental-vm-modules', bootstrap, '65536'], dir));
  try {
    assert.ok(h.control, 'control stream');

    const messages = [];
    let buffer = '';
    h.control.on('data', (chunk) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        messages.push(JSON.parse(buffer.slice(0, end)));
        buffer = buffer.slice(end + 1);
      }
    });

    const receive = async match => {
      assert.ok(await waitFor(() => messages.some(match) ? 'yes' : '', /yes/),
        JSON.stringify(messages) + h.collected.stderr.readFrom(0).text);
      return messages.splice(messages.findIndex(match), 1)[0];
    };
    const send = message => h.control.write(JSON.stringify(message) + '\n');
    const run = (i, code, extra = {}) => send({ t: 'q', m: 'run', i, a: [dir, {
      code, maxOutputBytes: 1 << 20, namespaces: [], programFormat: 'function-body',
      retainsState: false, disableNodeApi: true, ...extra,
    }] });
    const response = async id => {
      const message = await receive(m => m.t === 's' && m.i === id);
      assert.equal(message.e, undefined);
      return message.r;
    };

    const ready = await receive(() => true);
    assert.equal(ready.t, 'q');
    assert.equal(ready.m, 'ready');
    assert.equal(ready.i, undefined);
    assert.deepEqual(ready.a, [6]);

    run('1', 'return 6 * 7');
    assert.deepEqual((await response('1')).value, [42]);
    run('2', 'throw new Error("ptc failure")');
    const failed = await response('2');
    assert.equal(failed.error.kind, 'exception');
    assert.match(failed.error.message, /ptc failure/);

    // Cancel while the bootstrap is waiting for a host binding. The request
    // must settle without publishing a late value or poisoning the next run.
    run('3', 'await phone.wait({}); return 99', {
      namespaces: [{ global: 'phone', names: ['wait'] }],
    });
    const pending = await receive(m => m.m === 'invoke');
    assert.deepEqual(pending.a.slice(0, 2), ['phone', 'wait']);
    send({ t: 'q', m: 'revoke', a: [] });
    assert.deepEqual(await response('3'), {});
    run('4', 'return 43');
    assert.deepEqual((await response('4')).value, [43]);
  } finally {
    h.terminate();
    await h.done;
  }
});
