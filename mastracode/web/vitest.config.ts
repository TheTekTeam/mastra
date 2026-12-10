import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit:mastracode-web',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          // These two files use node:test, including nested subtests. The
          // package test command runs them first via the required native runner.
          exclude: [
            '**/node_modules/**',
            '**/dist/**',
            'src/mastra/htai-codex-native.test.ts',
            'src/mastra/subscription-native-pilot.test.ts',
          ],
        },
      },
      {
        test: {
          // Scenarios drive a real in-process controller server + AIMock; they
          // need network + node builtins, so run in the node environment.
          name: 'e2e:mastracode-web',
          environment: 'node',
          include: ['e2e/web/**/*.scenario.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
          // Run test files sequentially — each scenario starts its own AIMock
          // + AgentController + Hono server, and concurrent runs can cause
          // port/state collisions in the shared process.
          fileParallelism: false,
        },
      },
    ],
  },
});
