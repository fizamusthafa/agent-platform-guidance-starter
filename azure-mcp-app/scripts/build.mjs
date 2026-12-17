import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/widget.mjs'],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'inline',
  write: false,
});
const source = await readFile('src/assessment.html', 'utf8');
await mkdir('dist', { recursive: true });
await writeFile('dist/assessment.html', source.replace(
  '<!-- bundled-script -->',
  () => `<script type="module">${outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>`,
));
