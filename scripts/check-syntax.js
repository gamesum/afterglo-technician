// Build check: every script the app runs must parse the way it is loaded.
//
// Plain `node --check src/app.js` is NOT enough. app.js is an ES module
// (index.html loads it with type="module") in a package without
// "type": "module", and Node's module-syntax detection lets `--check` pass
// such a file even when it cannot be parsed. 1.3.0 shipped with a line break
// inside a string in app.js; the window never started.
//
//   ES modules       type="module" scripts in index.html and everything they
//                    import from this repo: checked as modules.
//   Classic scripts  other <script src> in index.html: checked as scripts.
//   Everything else  in src/ (main.js, preload.js): checked as CommonJS.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const rel = f => path.relative(ROOT, f).split(path.sep).join('/');
const ours = f => !f.split(path.sep).includes('node_modules');

const modules = new Set();
const classic = new Set();
const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
  const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(m[1]);
  if (!src) continue;
  const file = path.resolve(SRC, src[1]);
  if (!ours(file)) continue;
  (/\btype\s*=\s*["']module["']/i.test(m[1]) ? modules : classic).add(file);
}

// Follow relative imports so a module pulled in by app.js is checked as one.
const IMPORT = /^\s*(?:import|export)\b(?:[^'"]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]/gm;
const queue = [...modules];
while (queue.length) {
  const file = queue.pop();
  for (const m of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
    const dep = path.resolve(path.dirname(file), m[1]);
    if (ours(dep) && fs.existsSync(dep) && !modules.has(dep)) { modules.add(dep); queue.push(dep); }
  }
}

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(c|m)?js$/.test(e.name) ? [path.join(dir, e.name)] : []);

const failures = [];
let checked = 0;
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, 'utf8');
  checked++;
  if (modules.has(file)) {
    const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: text, encoding: 'utf8' });
    if (r.error) throw r.error;
    if (r.status !== 0) {
      failures.push(rel(file) + ' (ES module)\n' + r.stderr.replace(/\[stdin\]/g, rel(file)).split(/\r?\n/).slice(0, 5).join('\n'));
    }
  } else {
    try {
      if (classic.has(file)) new vm.Script(text, { filename: rel(file) });
      else vm.compileFunction(text, ['exports', 'require', 'module', '__filename', '__dirname'], { filename: rel(file) });
    } catch (e) {
      failures.push(rel(file) + (classic.has(file) ? ' (script)' : ' (CommonJS)') + '\n' + String(e.stack).split(/\r?\n/).slice(0, 5).join('\n'));
    }
  }
}

if (failures.length) {
  console.error('Syntax check FAILED. The app window would not start:\n\n' + failures.join('\n\n'));
  process.exit(1);
}
console.log('Syntax check passed: ' + checked + ' files (' + modules.size + ' ES modules, ' + classic.size + ' classic scripts, '
  + (checked - modules.size - classic.size) + ' CommonJS).');
