// Shared by both versions: validates every folder in skills/ and returns the files to add to a plugin ZIP.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validFile = /^[a-z0-9_!-][a-z0-9_. !-]*$/i;
const reservedFile = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const maxFileSize = 5 * 1024 * 1024;

export const defaultSkillsDir = new URL('../skills/', import.meta.url);

// Reads top-level "key: value" pairs, including quoted values and folded (> or |) blocks.
export function readFrontmatter(markdown) {
  const block = markdown.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  if (block === undefined) return undefined;
  const fields = {};
  const lines = block.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (/^[>|][-+]?$/.test(value)) {
      const parts = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || !lines[i + 1].trim())) parts.push(lines[++i].trim());
      value = parts.join(value.startsWith('|') ? '\n' : ' ').trim();
    } else if (/^(["']).*\1$/.test(value)) {
      value = value.slice(1, -1);
    }
    fields[match[1]] = value;
  }
  return fields;
}

export async function collectSkills(skillsDir = defaultSkillsDir) {
  const entries = {};
  const folders = [];
  async function addFiles(folder, zipPath) {
    const counts = { files: 0, bytes: 0 };
    async function visit(current, prefix) {
      for (const entry of await readdir(current, { withFileTypes: true })) {
        const path = join(current, entry.name);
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
    await visit(folder, zipPath);
  }

  const root = skillsDir instanceof URL ? fileURLToPath(skillsDir) : resolve(skillsDir);
  for (const skill of (await readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!skill.isDirectory()) continue;
    if (!validId.test(skill.name) || skill.name.length > 64) {
      throw new Error(`Use lowercase, kebab-case skill folders (up to 64 characters): ${skill.name}`);
    }
    const zipPath = `skills/${skill.name}`;
    await addFiles(join(root, skill.name), zipPath);
    const markdown = entries[`${zipPath}/SKILL.md`]?.toString('utf8');
    const { name, description } = (markdown && readFrontmatter(markdown)) ?? {};
    if (name !== skill.name || typeof description !== 'string' || !description.trim() || description.length > 1024) {
      throw new Error(`${zipPath}/SKILL.md needs frontmatter with a matching name and a description (1-1024 characters).`);
    }
    folders.push(`./${zipPath}`);
  }
  if (!folders.length) throw new Error('Add at least one skill folder in skills/.');
  return { entries, folders };
}
