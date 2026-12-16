// Build check: start the app for real (about 10 seconds, the window shows),
// and fail if the window logged an uncaught error or never drew the
// controller card. Uses the AG_TECH_SCREENSHOT build-check mode in main.js,
// which only works unpackaged and passes the window's console through.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

let electron;
try { electron = require('electron'); } catch (e) {
  console.error('Smoke test: Electron is not installed (' + e.message + '). Run: node node_modules/electron/install.js');
  process.exit(1);
}

const shot = path.join(os.tmpdir(), 'afterglo-technician-smoke.png');
fs.rmSync(shot, { force: true });
const env = {
  ...process.env,
  // Own data folder: runs even while the installed app is open, and leaves its firmware cache alone.
  AG_TECH_USER_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'afterglo-technician-smoke-')),
  AG_TECH_SCREENSHOT: shot,
  AG_TECH_SCREENSHOT_JS: "console.log('SMOKE card=' + document.getElementById('usbCard').innerHTML.trim().length)",
};
delete env.ELECTRON_RUN_AS_NODE; // set, electron.exe runs as plain Node

const r = spawnSync(electron, ['.'], { cwd: path.join(__dirname, '..'), env, encoding: 'utf8', timeout: 60000, windowsHide: true });
const out = (r.stdout || '') + '\n' + (r.stderr || '');
const windowLines = out.split(/\r?\n/).filter(l => l.startsWith('[window]'));
const uncaught = windowLines.filter(l => /\bUncaught\b/.test(l));
const card = /SMOKE card=(\d+)/.exec(out);

const problems = [];
if (r.error) problems.push('the app did not finish (' + r.error.message + ')');
else if (r.status !== 0) problems.push('the app exited with code ' + r.status);
if (uncaught.length) problems.push('the window threw:\n  ' + uncaught.join('\n  '));
if (!card) problems.push('the window never ran the check script');
else if (Number(card[1]) === 0) problems.push('the controller card is empty (the window did not start)');
if (!fs.existsSync(shot)) problems.push('no screenshot was saved');

if (problems.length) {
  console.error('Smoke test FAILED:\n- ' + problems.join('\n- '));
  if (windowLines.length) console.error('\nWindow console:\n  ' + windowLines.join('\n  '));
  process.exit(1);
}
console.log('Smoke test passed: window started, controller card drawn, no uncaught errors. Screenshot: ' + shot);
