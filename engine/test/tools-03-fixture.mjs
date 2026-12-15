// Same providers and native root as the web profile. A missing dependency
// must fail here before a test can exercise a partially mounted plugin.
import assert from 'node:assert/strict';
import { SessionDataService } from '@deepseek-ai/dsh-session-data';
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection';
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt';
import ToolsService from '@deepseek-ai/dsh-tools';
import * as nativeRegistry from '@deepseek-ai/dsh-tool-registry-native';

export async function mountTools(ctx) {
  await ctx.plugin(SessionDataService);
  await ctx.plugin(SessionProjectionRegistry);
  await ctx.plugin(SystemPrompt, {});
  await ctx.plugin(ToolsService, {});
  await ctx.plugin(nativeRegistry);
  assert.deepEqual(ctx.tools.getAll(), []);
}
