import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { zipSync } from 'fflate';
import { collectSkills, defaultSkillsDir } from '../../tools/skills.mjs';

const root = 'appPackage';
const { values, positionals } = parseArgs({
  options: {
    'mcp-url': { type: 'string' },
    'app-id': { type: 'string' },
    'skills-dir': { type: 'string' },
  },
  allowPositionals: false,
});
if (positionals.length || !values['mcp-url'] || !values['app-id']) {
  throw new Error('Usage: npm run package:plugin -- --mcp-url https://your-host/mcp --app-id <stable-guid>');
}
const endpoint = new URL(values['mcp-url']);
if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname === '/') {
  throw new Error('Use an HTTPS MCP endpoint with a path and no credentials, query, or fragment.');
}
if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(values['app-id'])) {
  throw new Error('--app-id must be a GUID. Reuse it for future versions of the same plugin.');
}

const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
manifest.id = values['app-id'];
manifest.agentConnectors[0].toolSource.remoteMcpServer.mcpServerUrl = endpoint.href;
manifest.validDomains = [...new Set([...manifest.validDomains, endpoint.hostname])];
const { entries, folders } = await collectSkills(values['skills-dir'] ?? defaultSkillsDir);
manifest.agentSkills = folders.map((folder) => ({ folder }));

for (const icon of Object.values(manifest.icons)) entries[icon] = await readFile(join(root, icon));
entries['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2));
await mkdir('dist', { recursive: true });
await writeFile('dist/agent-platform-guide.zip', zipSync(entries));
console.log(`Packaged ${folders.length} skills in dist/agent-platform-guide.zip`);