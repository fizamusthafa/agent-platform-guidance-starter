import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

test('the SPFx plugin ZIP wires the SharePoint MCP endpoint, the declarative agent and every skill', async (t) => {
  const project = fileURLToPath(new URL('..', import.meta.url));
  const skills = await mkdtemp(join(tmpdir(), 'spfx-skills-'));
  t.after(() => rm(skills, { force: true, recursive: true }));
  await cp(new URL('../../skills/', import.meta.url), skills, { recursive: true });
  await mkdir(join(skills, 'data-policy'));
  await writeFile(join(skills, 'data-policy', 'SKILL.md'), '---\nname: data-policy\ndescription: >\n  Check approved\n  data policy\n---\n\nTEST-42.');

  execFileSync(process.execPath, [
    join(project, 'scripts', 'package-plugin.mjs'),
    '--sharepoint-origin', 'https://contoso.sharepoint.com/', '--skills-dir', skills, '--no-validate',
  ], { cwd: project });
  const entries = unzipSync(await readFile(join(project, 'dist', 'agent-platform-guide-spfx.zip')));
  const json = (name) => JSON.parse(Buffer.from(entries[name]).toString());
  const manifest = json('manifest.json');
  const solutionId = JSON.parse(await readFile(join(project, 'config', 'package-solution.json'), 'utf8')).solution.id;
  const endpoint = `https://contoso.sharepoint.com/_api/mcp/spfx?solutionId=${solutionId}`;

  assert.equal(manifest.manifestVersion, 'devPreview');
  assert.deepEqual(manifest.agentConnectors[0].toolSource.remoteMcpServer, { mcpServerUrl: endpoint, authorization: { type: 'None' } });
  const folders = ['skills/company-policy', 'skills/data-policy', 'skills/platform-assessment'];
  assert.deepEqual(manifest.agentSkills.map(({ folder }) => folder), folders);
  assert.deepEqual(json('declarativeAgent.json').agent_skills.map(({ folder }: { folder: string }) => folder), folders);
  assert.equal(manifest.copilotAgents.declarativeAgents[0].file, 'declarativeAgent.json');
  assert.match(json('declarativeAgent.json').instructions, /company-policy skill/);
  const plugin = json('ai-plugin.json');
  assert.deepEqual(plugin.functions, []);
  assert.equal(plugin.runtimes[0].spec.url, endpoint);
  assert.ok(entries['skills/company-policy/references/policy-register.md']);
  assert.ok(entries['color.png'] && entries['outline.png']);
});

test('the packager refuses a non-SharePoint origin', () => {
  const project = fileURLToPath(new URL('..', import.meta.url));
  assert.throws(() => execFileSync(process.execPath, [join(project, 'scripts', 'package-plugin.mjs'), '--sharepoint-origin', 'https://example.com', '--no-validate'], { cwd: project, stdio: 'pipe' }), /sharepoint-origin/);
});