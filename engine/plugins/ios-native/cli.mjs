// The model's tool list stays the same for a whole conversation: it heads every request, and
// any change there makes the provider read the whole conversation again uncached. So the phone's
// capabilities are not tools the model sees. They are one fixed command each, `device` and
// `browser`, run through `bash`, whose help comes from these same definitions. Each command call
// resolves the definition for that one call and runs it through DSH's own pipeline (approval,
// write confirmation, audit), so nothing about how a capability runs changes.
//
// The exception is a small capability the model needs at the moment it decides what to do, where
// a tool it can see would otherwise win: "remind me in 20 minutes" goes to the scheduler's
// `schedule_create` unless `notify` is in the list beside it. Those stay ordinary tools, always
// listed, which keeps the list fixed all the same.
import { AsyncLocalStorage } from 'node:async_hooks';
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline';
import { randomUUID } from 'node:crypto';
import { appendPluginRecord } from '@deepseek-ai/dsh-session-store';
import { currentActionCaller, withActionCaller } from '../../runtime/action-command.mjs';
import { refusalKind } from './binding.mjs';
import { cardFor, CARD_TOOLS } from './cards.mjs';
import { refusalBesideCard } from './refusals.mjs';
import { cardSeen } from './turn-source.mjs';

/** Capabilities listed as ordinary tools rather than behind `device`. */
export const LISTED = new Set(['notify']);

// Only a CLI lookup or its own dispatch sees these contributions. The model's
// ToolStep, other Agents and even a concurrent command never acquire them.
// Going through ctx.tools preserves each Agent's restrictions and shadowing.
const lookup = new AsyncLocalStorage();
const devices = new WeakSet();

/**
 * The app's record of one native call, beside the tool call that ran it: a card for what it
 * did (`card`, see cards.mjs) or the kind of refusal the user can answer (`refused`). The call is
 * the model's own: the `bash` call for a `device` command, the tool call for a listed tool. A
 * plugin record stays out of the model's history; the app reads it from the session's events.
 */
export const DEVICE_RECORD = 'plugin:ios-native/device';

export function registerDeviceTools(ctx, definitions, capabilityOf = new Map()) {
  if (!definitions.length) return;
  const { tools } = ctx;
  const native = new Set(definitions.filter(definition => definition.name !== 'browser'));
  ctx.on('tools/execute', async (exec, next) => {
    if (!exec.agent || !native.has(exec.definition)) return next();
    const result = await next();
    return answered(exec, result, capabilityOf.get(exec.name) ?? exec.name);
  });
  const hidden = new Map();
  for (const definition of definitions) {
    if (LISTED.has(definition.name)) {
      ctx.effect(() => tools.register(definition), 'ios-native ' + definition.name + ' tool');
    } else {
      hidden.set(definition.name, definition);
      devices.add(definition);
    }
  }
  const visible = scope => scope !== undefined && scope === lookup.getStore()?.agent;
  ctx.effect(() => tools.include({
    get: (name, scope) => visible(scope) && lookup.getStore().name === name ? hidden.get(name) : undefined,
    getAll: scope => visible(scope) && lookup.getStore().listing ? [...hidden.values()] : [],
  }), 'ios-native command capabilities');

  const screenshots = new WeakMap();
  ctx.on('tools/execute', async (exec, next) => {
    if (exec.name !== 'bash' || !exec.agent) return next();
    const owner = { agent: exec.agent, agents: ctx.get('agents'), tools, signal: exec.signal, images: [], callId: exec.callId };
    try {
      return await withActionCaller(owner, next);
    } finally {
      if (owner.images.length) screenshots.set(exec, owner.images);
      // A promoted or detached job outlives its model tool call.
      owner.images = undefined;
    }
  });
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const images = screenshots.get(exec);
    if (!images) return next();
    screenshots.delete(exec);
    const decision = await next();
    if (result.isError || result.value?.kind !== 'foreground' || result.value.exitCode !== 0
      || decision.kind !== 'accept' || Object.hasOwn(decision, 'content') || Object.hasOwn(decision, 'value')) return decision;
    return { ...decision, content: [...result.content, ...images] };
  });
}

/**
 * Note what a native call did for the app, and when it was refused in a turn the user typed in the
 * app, tell the agent the card under the command answers it (refusals.mjs). Recording never fails
 * the call: the card is extra, the result is what matters.
 */
function answered(exec, result, capability) {
  const session = exec.agent.session;
  const owner = currentActionCaller();
  const callId = owner?.agent === exec.agent && owner.callId ? owner.callId : exec.callId;
  const args = argumentsOf(exec.arguments);
  const base = { callId, capability, ...(typeof args.action === 'string' ? { action: args.action } : {}) };
  if (result.isError) {
    const kind = refusalKind(result.error?.info?.code);
    if (kind === undefined) return result;
    record(session, { ...base, refused: kind });
    if (!cardSeen(session)) return result;
    const message = refusalBesideCard(kind, capability, result.error.message);
    if (message === result.error.message) return result;
    return { ...result, error: { ...result.error, message }, content: [{ type: 'text', text: 'Error: ' + message }] };
  }
  if (CARD_TOOLS.has(exec.name)) {
    const card = cardFor(exec.name, args, result.value);
    if (card !== undefined) record(session, { ...base, card });
  }
  return result;
}

function argumentsOf(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function record(session, data) {
  if (!session) return;
  try {
    appendPluginRecord(session, DEVICE_RECORD, data);
  } catch {
    // A session that cannot take a record (closing, read-only) just shows no card.
  }
}

export function deviceDefinitions(tools, agent) {
  return lookup.run({ agent, listing: true }, () => tools.getAll(agent))
    .filter(definition => devices.has(definition) && definition.name !== 'browser');
}

export async function invokeDeviceTool(tools, agent, name, args, signal) {
  const selection = { agent, name };
  return lookup.run(selection, async () => {
    try {
      const definition = tools.get(name, agent);
      if (!devices.has(definition)) throw new Error(name + ' is unavailable in this conversation.');
      if (!agent.model.current()) throw new Error('Select a model for this conversation first.');
      // Admit only this exact definition. DSH re-resolves it at dispatch and
      // applies approval, guards, audit, cancellation and post-execution policy.
      const toolStep = ToolStep.capture({ getAll: () => [definition] }, agent);
      const batch = await tools.execute({ agent, signal, toolStep, calls: [
        { type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify(args) },
      ] });
      return batch.results[0].result;
    } finally {
      selection.agent = undefined; // A detached callback cannot retain the lookup.
    }
  });
}
