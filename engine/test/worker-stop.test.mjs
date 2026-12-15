import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { STOP_MESSAGE, answerStop, stopWorker } from '../runtime/worker-stop.mjs';

const module = new URL('../runtime/worker-stop.mjs', import.meta.url).href;

/// A worker standing in for the engine: like DSH, on SIGTERM it takes a moment to write out
/// what it holds, then exits. `handles: false` leaves SIGTERM unanswered.
async function engine(t, { handles = true } = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-worker-stop-')), 'session.jsonl');
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads');
    const fs = require('node:fs');
    (async () => {
      const { answerStop } = await import(workerData.module);
      if (workerData.handles) {
        process.on('SIGTERM', async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          fs.writeFileSync(workerData.file, 'held\\n');
          process.exit(0);
        });
      }
      answerStop(parentPort);
      parentPort.postMessage('ready');
    })();
  `, { eval: true, workerData: { module, file, handles } });
  // A failed timing assertion must not strand a live worker or hide the
  // failure from the test runner. Keep the explicit terminations below.
  t.after(async () => {
    await worker.terminate();
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
  assert.deepEqual(await once(worker, 'message', { signal: AbortSignal.timeout(15000) }), ['ready']);
  return { worker, file };
}

test('asked to stop, the engine writes out what it holds before it exits', async t => {
  const { worker, file } = await engine(t);
  const { outcome, ms } = await stopWorker(worker, { grace: 5000 });
  assert.equal(outcome, 'stopped');
  assert.ok(ms >= 100, `stopped after ${ms} ms, before it had written`);
  assert.equal(fs.readFileSync(file, 'utf8'), 'held\n');
  await worker.terminate();
});

test('cut off with terminate() alone, as restarting used to, it writes nothing', async t => {
  const { worker, file } = await engine(t);
  await worker.terminate();
  assert.equal(fs.existsSync(file), false);
});

test('an engine that does not stop in time is late, and is then cut off', async t => {
  const { worker, file } = await engine(t, { handles: false });
  const { outcome, ms } = await stopWorker(worker, { grace: 150 });
  assert.equal(outcome, 'late');
  assert.ok(ms >= 150 && ms < 2000, `late after ${ms} ms`);
  await worker.terminate();
  assert.equal(worker.threadId, -1);
  assert.equal(fs.existsSync(file), false);
});

test('a worker that has exited already is stopped at once', async () => {
  const worker = new Worker('process.exit(3)', { eval: true });
  await once(worker, 'exit');
  const started = Date.now();
  assert.equal((await stopWorker(worker, { grace: 5000 })).outcome, 'stopped');
  assert.ok(Date.now() - started < 1000);
});

test('the full grace interval is available and a late worker releases its listener', async () => {
  const worker = Object.assign(new EventEmitter(), { threadId: 1, postMessage() {} });
  for (const grace of [8, 19, 37, 56, 90]) {
    const { outcome, ms } = await stopWorker(worker, { grace });
    assert.equal(outcome, 'late');
    assert.ok(ms >= grace, `late after ${ms} ms of ${grace}`);
    assert.equal(worker.listenerCount('exit'), 0);
  }
});

test('only the stop message is raised as SIGTERM', () => {
  const port = new EventEmitter();
  const target = new EventEmitter();
  let terms = 0;
  target.on('SIGTERM', () => { terms += 1; });
  answerStop(port, target);
  port.emit('message', { type: 'dsh-ios/restart' });
  port.emit('message', 'ready');
  port.emit('message', null);
  assert.equal(terms, 0);
  port.emit('message', { type: STOP_MESSAGE });
  assert.equal(terms, 1);
});

test('no port, as on a desktop run outside a worker: nothing to answer', () => {
  assert.doesNotThrow(() => answerStop(null));
});
