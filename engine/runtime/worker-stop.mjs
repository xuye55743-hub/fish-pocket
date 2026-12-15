// Stopping the engine's worker so that it can wind down first (main.mjs, boot.mjs).
//
// main.mjs restarts the engine by replacing its worker. Cut off with terminate() alone, the
// engine loses what it has not written yet: DSH writes a new session out with its first
// event, and the events of a running turn a moment after they happen. A session made just
// before is then gone, while ds-bot may have saved a Bot pointing to it already, and that
// Bot's chat says the session is not found for good. So the worker is first asked to stop the
// way a desktop dsh is, by SIGTERM, which DSH answers by winding its plugins down, writing its
// sessions out and exiting.

/// What main.mjs posts to the worker to ask it to stop.
export const STOP_MESSAGE = 'dsh-ios/stop';

/// In the worker: a stop request from main.mjs, raised as the SIGTERM DSH listens for (a
/// worker gets no signals of its own).
export function answerStop(port, target = process) {
  port?.on('message', (message) => {
    if (message?.type === STOP_MESSAGE) target.emit('SIGTERM');
  });
}

/// Ask `worker` to stop and wait until it has exited, for at most `grace` ms. Resolves to
/// `stopped` (with how long it took) or `late`, when it has not exited by then and is still to
/// be cut off. A worker that has already exited is `stopped` at once.
export async function stopWorker(worker, { grace }) {
  const asked = performance.now();
  // threadId turns -1 just before the worker's 'exit' is emitted: until then it is still to come.
  if (worker.threadId === -1) return { outcome: 'stopped', ms: 0 };
  return new Promise(resolve => {
    let timer;
    const finish = outcome => {
      clearTimeout(timer);
      worker.off('exit', onExit);
      resolve({ outcome, ms: Math.floor(performance.now() - asked) });
    };
    const onExit = () => finish('stopped');
    // A Node timer can wake up a fraction of a millisecond early. Give the
    // engine the full grace period to flush its last events before cutting it off.
    const checkDeadline = () => {
      const left = grace - (performance.now() - asked);
      if (left > 0) timer = setTimeout(checkDeadline, Math.ceil(left));
      else finish('late');
    };
    worker.once('exit', onExit);
    timer = setTimeout(checkDeadline, grace);
    try {
      worker.postMessage({ type: STOP_MESSAGE });
    } catch {}
  });
}
