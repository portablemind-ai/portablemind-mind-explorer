// Packs manifest.src.json into an installable manifest.json, the way Service::AppExamples does for
// lib/apps/examples: every { "files": [paths] } under a tool's `code` or a view's `html` becomes those files' text,
// joined with "\n" in order. Paths must stay inside this directory. Prints each tool's and view's byte size.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const read = (p) => {
  const target = resolve(dir, p);
  const rel = relative(dir, target);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${p} is outside the app`);
  return readFileSync(target, 'utf8');
};
const inline = (value) => (value && Array.isArray(value.files) ? value.files.map(read).join('\n') : value);

const doc = JSON.parse(read('manifest.src.json'));
for (const tool of doc.tools ?? []) tool.code = inline(tool.code);
for (const view of doc.views ?? []) view.html = inline(view.html);

const out = JSON.stringify(doc, null, 2) + '\n';
writeFileSync(resolve(dir, 'manifest.json'), out);

const kb = (s) => `${Buffer.byteLength(s)} B`;
for (const view of doc.views ?? []) console.log(`view ${view.id}: ${kb(view.html)} (cap 200000)`);
for (const tool of doc.tools ?? []) {
  console.log(`tool ${tool.name}: code ${kb(tool.code)} (cap 50000), input_schema ${kb(JSON.stringify(tool.input_schema ?? {}))}` +
              `, read_only=${tool.read_only === true}, visibility=${JSON.stringify(tool.visibility ?? (tool.read_only ? ['model', 'app'] : ['model']))}`);
}
console.log(`manifest.json: ${kb(out)}`);
