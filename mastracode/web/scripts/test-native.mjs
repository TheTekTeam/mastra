import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = fileURLToPath(new URL('../', import.meta.url));
const tests = ['htai-codex-native.test', 'subscription-native-pilot.test'];
const output = mkdtempSync(join(tmpdir(), 'factory-native-tests-'));

function run(command, args) {
  const result = spawnSync(command, args, { cwd: webRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} failed (${result.signal ?? result.status})`);
  }
}

try {
  // Use the installed compiler directly. Never trigger an implicit install.
  run(join(webRoot, 'node_modules', '.bin', 'tsc'), [
    '--ignoreConfig', '--types', 'node', '--outDir', output,
    '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
    '--target', 'ES2022', '--strict', '--skipLibCheck',
    ...tests.map(name => `src/mastra/${name}.ts`),
  ]);
  writeFileSync(join(output, 'package.json'), '{"type":"module"}\n', { flag: 'wx' });
  run(process.execPath, ['--test', ...tests.map(name => join(output, `${name}.js`))]);
} finally {
  rmSync(output, { recursive: true, force: true });
}
