import { describe, expect, it } from 'vitest';
import type { AgentControllerEvent } from '@mastra/client-js';
import { isKnownAgentControllerEvent } from '@mastra/client-js';

import { initialChatRuntime, runtimeReducer } from '../../../factory-ui/src/ui/domains/chat/services/runtime';
import { runScenario } from './scenario-runner';

describe('web scenario: plan-approval token telemetry', () => {
  it('folds real plan approval SSE events through the production runtime reducer', async () => {
    await runScenario({
      name: 'plan-approval-tok-spike',
      description: 'Tool results do not create a decode window; only observed model generation is timed.',
      aimockFixture: 'plan-approval-tok-spike.json',
      run: async ({ driver }) => {
        const events: AgentControllerEvent[] = [];
        const session = driver.getClient().getAgentController('code').session('web-scenario-plan-approval-tok-spike');
        const sub = await session.subscribe({ onEvent: event => events.push(event) });
        try {
          await driver.switchMode('plan');
          await driver.submit('Propose a tok/s spike reproduction plan');
          const prompt = await driver.waitForSuspension();
          expect(prompt.toolName).toBe('submit_plan');
          await driver.respond({ action: 'approved' });
          await driver.waitForText('Plan approved');
          await driver.waitForIdle();

          // Replay the captured wire events through the actual UI reducer.
          // Check the tool-result event independently of delivery timing.
          let runtime = initialChatRuntime;
          let usageEvents = 0;
          let toolResults = 0;
          let pendingToolResult = false;
          let untimedToolUsage = 0;
          for (const event of events) {
            if (!isKnownAgentControllerEvent(event)) continue;
            const before = runtime;
            runtime = runtimeReducer(runtime, { type: 'event', event });
            if (event.type === 'tool_end') {
              toolResults++;
              expect(runtime._decodeStartedAt).toBe(before._decodeStartedAt);
              expect(runtime._decodeLastDeltaAt).toBe(before._decodeLastDeltaAt);
              pendingToolResult = true;
            }
            if (event.type === 'usage_update') {
              usageEvents++;
              expect(runtime.usage).toEqual(event.usage);
              if (before._decodeStartedAt === 0) {
                expect(runtime.tokensPerSec).toBe(before.tokensPerSec);
                if (pendingToolResult) untimedToolUsage++;
              }
              pendingToolResult = false;
              expect(Number.isFinite(runtime.tokensPerSec)).toBe(true);
              expect(runtime.tokensPerSec).toBeGreaterThanOrEqual(0);
            }
          }
          expect(usageEvents).toBeGreaterThan(0);
          expect(toolResults).toBeGreaterThan(0);
          expect(untimedToolUsage).toBeGreaterThan(0);
        } finally {
          sub.unsubscribe();
        }
      },
    });
  });
});
