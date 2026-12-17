import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

test('the plugin ZIP registers a new company policy skill and includes its references', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'platform-guide-test-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  await cp(new URL('../appPackage/', import.meta.url), join(cwd, 'appPackage'), { recursive: true });
  await cp(new URL('../../skills/', import.meta.url), join(cwd, 'skills'), { recursive: true });

  const skill = join(cwd, 'skills', 'data-policy');
  await mkdir(join(skill, 'references'), { recursive: true });
  await writeFile(join(skill, 'SKILL.md'), '---\nname: data-policy\ndescription: Check approved data policy\n---\n\nRead [policy](references/policy.md).');
  await writeFile(join(skill, 'references', 'policy.md'), 'TEST-42: check data residency.');
  const endpoint = 'https://guidance.example.org/mcp';
  const id = 'aeb265d0-f4d5-4db4-bcb1-ca59e1beec55';
  execFileSync(process.execPath, [
    fileURLToPath(new URL('../scripts/package-plugin.mjs', import.meta.url)),
    '--mcp-url', endpoint, '--app-id', id, '--skills-dir', join(cwd, 'skills'),
  ], { cwd });
  const entries = unzipSync(await readFile(join(cwd, 'dist', 'agent-platform-guide.zip')));
  const manifest = JSON.parse(Buffer.from(entries['manifest.json']).toString());
  assert.equal(manifest.id, id);
  assert.equal(manifest.agentConnectors[0].toolSource.remoteMcpServer.mcpServerUrl, endpoint);
  assert.deepEqual(manifest.validDomains, ['guidance.example.org']);
  assert.deepEqual(manifest.agentSkills.map(({ folder }) => folder).sort(), [
    './skills/company-policy', './skills/data-policy', './skills/platform-assessment',
  ]);
  assert.equal(Buffer.from(entries['skills/data-policy/references/policy.md']).toString(), 'TEST-42: check data residency.');
  for (const [file, size] of [['color.png', 192], ['outline.png', 32]]) {
    const png = Buffer.from(entries[file]);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  assert.ok(Object.keys(entries).every((path) => path.startsWith('skills/') || !path.includes('/')));
});
