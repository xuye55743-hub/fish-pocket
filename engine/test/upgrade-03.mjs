// Run with the original installed engine directory as the only argument.
// All application state lives in a disposable profile. Only the streaming
// model service is a fixture. Sessions and tools run through both real hosts.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { withEngine } from './engine-03-process.mjs';
import { nativeClient } from './native-03-checks.mjs';

const baseline = path.resolve(process.argv[2]);
const candidate = fileURLToPath(new URL('../', import.meta.url));
const version = async engine => JSON.parse(await fs.readFile(
  path.join(engine, 'node_modules/@deepseek-ai/dsh/package.json'), 'utf8')).version;
assert.equal(await version(baseline), '0.2.2-rc.5');
assert.equal(await version(candidate), '0.3.0-rc.2');

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-upgrade-'));
const dir = path.join(tmp, 'data');
const backup = path.join(tmp, 'before');
const extraEnv = { FISH_TEST_KEY: 'local-fixture' };
const provider = 'upgrade-local';
const model = 'fish-model';
const voice = { allowSessions: true, ready: true, allowBots: false, guidance: 'voice-upgrade-fixture' };
let phase, sessionId, deletedId, trashId, baseURL;
const requests = [];
const server = http.createServer(async (req, res) => {
  if (req.url !== '/v1/chat/completions') return res.writeHead(404).end();
  let body = '';
  for await (const chunk of req) body += chunk;
  const payload = JSON.parse(body);
  // Automatic titles make their own requests without tools.
  if (payload.tools?.length) requests.push(payload);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, reason) => res.write('data: ' + JSON.stringify({
    id: 'chatcmpl-fixture', object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000), model,
    choices: [{ index: 0, delta, finish_reason: reason }],
  }) + '\n\n');
  send({ role: 'assistant', content: payload.tools?.length ? 'reply-' + phase : 'Title' }, null);
  send({}, 'stop');
  res.end('data: [DONE]\n\n');
});

async function checkProfile(auth) {
  const { request, apply, call } = nativeClient(auth);
  const rpc = (method, request) => call(method, { request });
  const list = async () => (await call('session/list', { _request: {} })).items;
  const listed = async id => (await list()).some(row => row.sessionId === id);
  const setVoice = async allowSessions => {
    const result = await request('/api/ios-voice-message/settings', { ...voice, allowSessions });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).ok, true);
  };
  if (phase === 'before') {
    const { workspace } = await rpc('workspace/create', { path: path.join(dir, 'workspace') });
    const config = {
      api: 'openai-completions', baseURL, apiKeyEnv: 'FISH_TEST_KEY',
      models: [model, 'mini-model'].map(id => ({ id, name: id, maxTokens: 1024, contextWindow: 65536 })),
    };
    await call('settings/update', { ns: 'llm-pi-ai', patch: { providers: { [provider]: config } } });
    await setVoice(true);
    const create = async () => (await rpc('session/create', {
      workspaceId: workspace.workspaceId, agentPreset: 'chat',
    })).sessionId;
    sessionId = await create();
    deletedId = await create();
    trashId = (await apply('delete', deletedId)).id;
    await rpc('session/selectModel', { sessionId, provider, model });
  }
  if (phase === 'upgrade') {
    // DSH 0.3 gates web_search on provider readiness. Give its own route
    // a local fixture so no public endpoint or real credentials are needed.
    await call('settings/update', { ns: 'web-deepseek-api',
      patch: { searchApiKeyEnv: 'FISH_TEST_KEY', searchBaseURL: baseURL } });
  }
  const { namespaces } = await call('settings/describe');
  const pi = namespaces.find(x => x.ns === 'llm-pi-ai');
  assert.equal(pi.value.providers[provider].baseURL, baseURL);
  const saved = JSON.parse(await fs.readFile(path.join(dir, 'voice-message.json'), 'utf8'));
  assert.equal(saved.guidance, voice.guidance);
  assert.equal(await listed(sessionId), true);
  assert.equal(await listed(deletedId), false);
  if (phase === 'upgrade' || phase === 'restart') {
    const catalog = await call('models/catalog');
    const group = catalog.groups.find(item => item.id === provider);
    assert.ok(group?.models.some(entry => entry.id === model));
    assert.equal(catalog.default.provider, provider);
    assert.equal(catalog.default.model, model);
    await call('models/initializeDefaultModel');
    // Mini Apps change a single session without rewriting the user's default.
    const choose = async id => {
      const result = await request('/api/ios-host/session-model', { sessionId, model: provider + '/' + id });
      assert.equal(result.status, 200);
      assert.deepEqual((await result.json()).selected, { provider, model: id });
    };
    await choose('mini-model');
    assert.deepEqual((await call('models/catalog')).default, catalog.default);
    await choose(model);
  }
  if (phase === 'upgrade' || phase === 'rollback') {
    await apply('restore', trashId);
    assert.equal(await listed(deletedId), true);
    const entry = await apply('delete', deletedId);
    assert.equal((await apply('purge', entry.id)).removed, 1);
    assert.equal(await listed(deletedId), false);
  }
  if (phase === 'restart') await setVoice(false);
  const start = requests.length;
  const turn = await rpc('session/prompt', {
    requestId: randomUUID(), sessionId, mode: 'queue',
    content: [{ type: 'text', text: 'prompt-' + phase }], clientTimeZone: 'Asia/Shanghai',
  });
  assert.equal(turn.accepted, true);
  const end = Date.now() + 30000;
  let history = '';
  while (Date.now() < end) {
    await sleep(150);
    const row = (await list()).find(r => r.sessionId === sessionId);
    if (row.running || start === requests.length) continue;
    const seq = row.projections.asOfSeq;
    const { records } = await rpc('session/page', {
      address: { kind: 'session', sessionId }, throughSeq: seq, beforeSeq: seq,
      maxMessages: 500, turnWindow: { minMessages: 30, minTurns: 2 },
    });
    history = JSON.stringify(records.filter(r => r.event.type === 'assistant/message'));
    if (history.includes('reply-' + phase)) break;
  }
  assert.ok(history.includes('reply-' + phase), 'assistant reply in session history at ' + phase);
  const actual = requests[start];
  assert.equal(actual.model, model);
  const messages = JSON.stringify(actual.messages);
  assert.ok(messages.includes('prompt-' + phase));
  if (phase !== 'before') assert.ok(messages.includes('reply-before'));
  if (phase === 'restart') assert.ok(messages.includes('reply-upgrade'));
  if (phase === 'rollback') assert.ok(!messages.includes('reply-upgrade'));
  const tools = actual.tools.map(t => t.function.name);
  for (const name of ['web_search', 'web_fetch', 'open_in_agent', 'read', 'read_image']) {
    assert.ok(tools.includes(name), phase + ' missing ' + name);
  }
  for (const name of ['bash', 'write', 'edit', 'apply_patch', 'run_code', 'skill']) {
    assert.ok(!tools.includes(name), phase + ' exposed ' + name);
  }
  assert.equal(tools.includes('send_voice_message'), phase !== 'restart');
  console.log('Verified chat history, tools, model, voice and trash at', phase);
}

async function launch(engine, step) {
  phase = step;
  await withEngine({ engine, dir, extraEnv }, checkProfile);
}

try {
  await fs.mkdir(dir);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  baseURL = 'http://127.0.0.1:' + server.address().port + '/v1';
  await launch(baseline, 'before');
  await fs.cp(dir, backup, { recursive: true, verbatimSymlinks: true });
  await launch(candidate, 'upgrade');
  await launch(candidate, 'restart');
  // Restore a stopped engine's snapshot at its original path. Never open
  // upgraded data with an older engine or assume an in-place downgrade.
  await fs.rename(dir, path.join(tmp, 'upgraded'));
  await fs.rename(backup, dir);
  await launch(baseline, 'rollback');
} finally {
  server.close();
  await fs.rm(tmp, { recursive: true, force: true });
}
