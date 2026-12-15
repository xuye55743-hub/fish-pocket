// Use the same request envelopes as EngineClient, BotModel and SessionDeletion.
// The caller starts an isolated engine and passes its temporary data folder.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export function nativeClient({ url, cookie }) {
  const request = (route, payload) => fetch(new URL(route, url), {
    headers: { cookie, accept: 'application/json', 'content-type': 'application/json', origin: url.origin },
    method: payload === undefined ? 'GET' : 'POST',
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  const post = async (route, body) => {
    const response = await request(route, body);
    assert.equal(response.status, 200, route);
    const reply = await response.json();
    const result = reply.result ?? reply;
    assert.equal(result.ok, true, route + ' ' + (result.error?.code ?? ''));
    return result.value;
  };
  const call = (method, args = {}) => post('/api/' + method, {
    type: 'client-request', rpcId: randomUUID(), method, payload: { args },
  });
  const apply = async (action, id) => {
    assert.ok(id);
    const [receipt] = await post('/api/dsh-session-delete-api/apply', { action, ids: [id] });
    assert.equal(receipt.id, id);
    assert.equal(receipt.ok, true, action + ' ' + (receipt.error?.code ?? ''));
    return receipt.value;
  };
  return { request, post, call, apply };
}

export async function checkNative({ url, cookie, dir, engine, market }) {
  const { request, post, call, apply } = nativeClient({ url, cookie });
  const state = await post('/api/bot', { endpoint: 'state', payload: {} });
  assert.ok(Array.isArray(state.bots) && Array.isArray(state.rooms), 'Bot team state');
  const { workspace } = await call('workspace/create', { request: { path: path.join(dir, 'workspace') } });
  const { sessionId } = await call('session/create', { request: { workspaceId: workspace.workspaceId, agentPreset: 'chat' } });
  assert.ok(sessionId);
  const listed = async () => (await call('session/list', { _request: {} })).items.some(item => item.sessionId === sessionId);
  assert.ok(await listed());
  const entry = await apply('delete', sessionId);
  assert.equal(entry.sessionId, sessionId);
  assert.equal(await listed(), false);
  await apply('restore', entry.id);
  assert.ok(await listed());
  const second = await apply('delete', sessionId);
  assert.equal((await apply('purge', second.id)).removed, 1);
  assert.equal(await listed(), false);
  console.log('Native API passed Bot state, chat creation, delete, restore and purge');

  if (!market) return;
  // Install the exact package already resolved by CI into this disposable web
  // profile. Only the real plugin manager may enable and disable the bundle.
  const profile = path.join(dir, 'dsh', 'profiles', 'web');
  const name = 'dshmarket';
  const manifest = path.join(profile, 'package.json');
  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'));
  const modules = path.join(profile, 'node_modules');
  await fs.mkdir(modules, { recursive: true });
  await fs.symlink(path.join(engine, 'node_modules', name), path.join(modules, name), 'dir');
  pkg.dependencies = { ...pkg.dependencies, [name]: '1.88.2' };
  await fs.writeFile(manifest, JSON.stringify(pkg));
  const status = () => request('/dsh-market/status');
  assert.equal((await status()).status, 404);
  const toggle = async enabled => {
    const result = await call('pluginManager/setBundleEnabled', { name, enabled });
    assert.equal(result.application, 'applied');
    assert.equal(result.enabled, enabled);
  };
  await toggle(true);
  const active = await status();
  assert.equal(active.status, 200);
  assert.equal((await active.json()).version, '1.88.2');
  await toggle(false);
  assert.equal((await status()).status, 404);
  console.log('dshmarket 1.88.2 enabled, served status and disabled');
}
