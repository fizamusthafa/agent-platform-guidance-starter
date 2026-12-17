// Packages the SPFx Copilot component, declarative agent and shared skills as one Microsoft 365 plugin.
// Run after `npm run build`: the Heft clean step deletes dist/.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { zipSync } from 'fflate';
import { collectSkills, defaultSkillsDir } from '../../tools/skills.mjs';

const { values, positionals } = parseArgs({
  options: {
    'sharepoint-origin': { type: 'string' },
    'skills-dir': { type: 'string' },
    'no-validate': { type: 'boolean', default: false },
  },
  allowPositionals: false,
});
const origin = values['sharepoint-origin']?.replace(/\/$/, '');
if (positionals.length || !origin || !/^https:\/\/[a-z0-9-]+\.sharepoint(?:\.com|\.us|-mil\.us|\.de|\.cn)$/i.test(origin)) {
  throw new Error('Usage: npm run package:plugin -- --sharepoint-origin https://contoso.sharepoint.com');
}

const load = async (path) => JSON.parse(await readFile(path, 'utf8'));
const solution = (await load('config/package-solution.json')).solution;
const endpoint = `${origin}/_api/mcp/spfx?solutionId=${solution.id}`;

// The SPFx MCP endpoint lives on the tenant's SharePoint origin and uses the special "None" authorization:
// SharePoint signs the user in. Don't add a static function catalog; the host discovers the component's tools.
const manifest = await load('copilot/manifest.json');
manifest.$schema = 'https://developer.microsoft.com/json-schemas/teams/vDevPreview/MicrosoftTeams.schema.json';
manifest.manifestVersion = 'devPreview';
const { entries, folders } = await collectSkills(values['skills-dir'] ?? defaultSkillsDir);
manifest.agentSkills = folders.map((folder) => ({ folder }));
manifest.agentConnectors = [{
  id: 'agent-platform-guide-ui',
  displayName: 'Agent platform assessment',
  description: 'Opens a guided assessment card and returns an initial platform recommendation.',
  toolSource: { remoteMcpServer: { mcpServerUrl: endpoint, authorization: { type: 'None' } } },
}];

const agent = await load('copilot/declarativeAgent.json');
agent.instructions = await readFile('copilot/instruction.txt', 'utf8');
// Plugin-level agentSkills don't reach the declarative agent; it needs its own agent_skills (DA manifest v1.9, max 8).
if (folders.length > 8) throw new Error('A declarative agent can reference at most 8 skills.');
agent.$schema = 'https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.9/schema.json';
agent.version = 'v1.9';
agent.agent_skills = folders.map((folder) => ({ folder }));
const plugin = await load('copilot/ai-plugin.json');
plugin.functions = [];
plugin.runtimes = [{ type: 'RemoteMCPServer', auth: { type: 'None' }, spec: { url: endpoint }, run_for_functions: ['*'] }];

for (const document of [['manifest.json', manifest], ['declarativeAgent.json', agent], ['ai-plugin.json', plugin]]) {
  entries[document[0]] = Buffer.from(`${JSON.stringify(document[1], null, 2)}\n`);
}
for (const icon of Object.values(manifest.icons)) entries[icon] = await readFile(join('copilot', icon));

const output = join('dist', 'agent-platform-guide-spfx.zip');
await mkdir('dist', { recursive: true });
await writeFile(output, zipSync(entries));

if (!values['no-validate']) {
  try {
    execFileSync('atk', ['validate', '--package-file', output, '--interactive', 'false'], {
      stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ATK_CLI_SKILL: 'true' },
    });
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Install the Microsoft 365 Agents Toolkit CLI (npm i -g @microsoft/m365agentstoolkit-cli) or pass --no-validate.');
    throw error;
  }
}
console.log(`Packaged ${folders.length} skills in ${output}`);
console.log(`SPFx MCP endpoint: ${endpoint}`);
