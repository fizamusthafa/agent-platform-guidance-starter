import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { zipSync } from 'fflate';
import { parse } from 'yaml';

const root = 'appPackage';
const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validFile = /^[a-z0-9_!-][a-z0-9_. !-]*$/i;
const reservedFile = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const maxFileSize = 5 * 1024 * 1024;
const { values, positionals } = parseArgs({
  options: {
    'mcp-url': { type: 'string' },
    'app-id': { type: 'string' },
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
manifest.agentSkills = [];
manifest.agentConnectors[0].toolSource.remoteMcpServer.mcpServerUrl = endpoint.href;
manifest.validDomains = [...new Set([...manifest.validDomains, endpoint.hostname])];
const entries = {};

async function addSkillFiles(diskPath, zipPath) {
  const counts = { files: 0, bytes: 0 };
  async function visit(folder, prefix) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      const relative = `${prefix}/${entry.name}`;
      if (!validFile.test(entry.name) || reservedFile.test(entry.name) || /[. ]$/.test(entry.name)) {
        throw new Error(`Unsupported skill path: ${relative}`);
      }
      if (entry.isDirectory()) {
        await visit(path, relative);
      } else if (entry.isFile()) {
        const { size } = await lstat(path);
        if (relative !== `${zipPath}/SKILL.md`) {
          counts.files++;
          counts.bytes += size;
          if (size > maxFileSize || counts.files > 20 || counts.bytes > 2 * maxFileSize) {
            throw new Error(`Companion file limits exceeded in ${zipPath}.`);
          }
        }
        entries[relative] = await readFile(path);
      } else {
        throw new Error(`Only regular files and directories are supported: ${relative}`);
      }
    }
  }
  await visit(diskPath, zipPath);
}

for (const skill of await readdir(join(root, 'skills'), { withFileTypes: true })) {
  if (!skill.isDirectory() || !validId.test(skill.name) || skill.name.length > 64) {
    throw new Error(`Use lowercase, kebab-case skill folders (up to 64 characters): ${skill.name}`);
  }
  const diskPath = join(root, 'skills', skill.name);
  const zipPath = `skills/${skill.name}`;
  await addSkillFiles(diskPath, zipPath);
  const markdown = entries[`${zipPath}/SKILL.md`]?.toString('utf8');
  const frontmatter = markdown?.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (!frontmatter) throw new Error(`${zipPath}/SKILL.md needs YAML frontmatter.`);
  const { name, description } = parse(frontmatter) ?? {};
  if (name !== skill.name || typeof description !== 'string' || !description.trim() || description.length > 1024) {
    throw new Error(`${zipPath}/SKILL.md needs a matching name and a description (1-1024 characters).`);
  }
  manifest.agentSkills.push({ folder: `./${zipPath}` });
}
if (!manifest.agentSkills.length) throw new Error('Add at least one skill in appPackage/skills.');

for (const icon of Object.values(manifest.icons)) entries[icon] = await readFile(join(root, icon));
entries['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2));
await mkdir('dist', { recursive: true });
await writeFile('dist/agent-platform-guide.zip', zipSync(entries));
console.log(`Packaged ${manifest.agentSkills.length} skills in dist/agent-platform-guide.zip`);
