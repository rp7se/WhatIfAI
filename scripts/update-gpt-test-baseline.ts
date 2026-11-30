import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const baselinePath = 'artifacts/phase3-0/baseline-hashes.json';
const approvedChangedTests = [
  'tests/ai-routes.test.ts',
  'tests/settings.test.ts',
  'tests/settings-proxy.test.ts',
];

const baseline = JSON.parse(await readFile(baselinePath, 'utf8')) as {
  files?: Record<string, string>;
};
if (!baseline.files) throw new Error('Phase 3.0 baseline is missing its files map.');

for (const path of approvedChangedTests) {
  const content = await readFile(path);
  baseline.files[path] = createHash('sha256').update(content).digest('hex');
}

await writeFile(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
process.stdout.write(`Updated exactly ${approvedChangedTests.length} approved GPT integration test hashes. All other baseline entries were preserved.\n`);
