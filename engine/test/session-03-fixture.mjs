// In-memory session using the new public data/store contracts. Do not mock
// append, surface, or plugin records: regressions must exercise the real log.
import { Context } from '@deepseek-ai/cordis';
import { Session } from '@deepseek-ai/dsh-session-store';
import { ArraySessionData, SessionDataService } from '@deepseek-ai/dsh-session-data';
import { buildSessionHeader, checkSessionLog } from '@deepseek-ai/dsh-session';
export function createTestSession(id) {
  const ctx = new Context();
  const service = new SessionDataService(ctx);
  const header = buildSessionHeader(id);
  const checked = checkSessionLog(id, header, undefined, undefined, 'snapshot');
  return Session.fromData(new ArraySessionData(checked, service), { mode: 'create' });
}
