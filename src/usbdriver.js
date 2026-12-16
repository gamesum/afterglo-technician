// When the window finds no controller on USB: is one plugged in that Windows
// cannot use, almost always because this computer has no driver for its
// USB-serial chip? Then say exactly that, instead of "no controller found".
// (A new PC with a CH340K controller shows "USB Serial", Windows code 28, and
// no COM port, so the window has nothing to open.)
'use strict';
const path = require('path');
const { execFile } = require('child_process');

const WCH_CH341 = { driver: 'WCH CH341SER', url: 'https://www.wch-ic.com/downloads/CH341SER_EXE.html' };
const WCH_CH343 = { driver: 'WCH CH343SER', url: 'https://www.wch-ic.com/downloads/CH343SER_EXE.html' };

// Same vendors as USB_VENDORS in main.js. First match wins.
const CHIPS = [
  { vid: '1A86', pid: /^7522$/, chip: 'WCH CH340K', ...WCH_CH341 },
  { vid: '1A86', pid: /^55/, chip: 'WCH CH9102 / CH343', ...WCH_CH343 },
  { vid: '1A86', pid: /./, chip: 'WCH CH340', ...WCH_CH341 },
  { vid: '10C4', pid: /./, chip: 'Silicon Labs CP210x', driver: 'Silicon Labs CP210x', url: 'https://www.silabs.com/software-and-tools/usb-to-uart-bridge-vcp-drivers' },
  { vid: '0403', pid: /./, chip: 'FTDI', driver: 'FTDI VCP', url: 'https://ftdichip.com/drivers/vcp-drivers/' },
  { vid: '303A', pid: /./, chip: 'Espressif USB', driver: null, url: null }, // Windows' own driver
];

/** The only pages the window may ask to open (shell.openExternal). */
const DRIVER_PAGES = new Set(CHIPS.map(c => c.url).filter(Boolean));

// Windows Device Manager codes that mean "the driver is missing or broken".
// 1 not configured, 18 reinstall, 28 not installed, 31 cannot load,
// 37/39 failed or missing, 52 signature not verified.
const DRIVER_PROBLEMS = new Set([1, 18, 28, 31, 37, 39, 52]);

/**
 * devices: Get-PnpDevice entries { InstanceId, Status, Problem } (Problem is
 * the ConfigManagerErrorCode). Returns null when no known chip has a problem,
 * else { kind: 'driver' | 'device', chip, driver, url, problem, id }.
 */
function driverAdvice(devices) {
  const list = Array.isArray(devices) ? devices : devices ? [devices] : [];
  const found = [];
  for (const d of list) {
    const m = /^USB\\VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i.exec(String((d && d.InstanceId) || ''));
    if (!m) continue;
    const problem = Number(d.Problem) || 0;
    if (problem === 0 && String(d.Status).toUpperCase() === 'OK') continue;
    const vid = m[1].toUpperCase();
    const pid = m[2].toUpperCase();
    const c = CHIPS.find(x => x.vid === vid && x.pid.test(pid));
    if (!c) continue;
    const missing = DRIVER_PROBLEMS.has(problem) && !!c.url;
    found.push({ kind: missing ? 'driver' : 'device', chip: c.chip, driver: c.driver, url: missing ? c.url : null, problem, id: vid + ':' + pid });
  }
  return found.find(a => a.kind === 'driver') || found[0] || null;
}

/** Present USB devices from the known chip vendors, as Windows sees them. [] elsewhere or on any error. */
function queryWindows() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match '^USB\\\\VID_(10C4|1A86|0403|303A)&PID_' } | "
    + "Select-Object InstanceId, Status, @{n='Problem';e={[int]$_.ConfigManagerErrorCode}} | ConvertTo-Json -Compress";
  return new Promise(resolve => {
    execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15000 }, (err, stdout) => {
      if (err) return resolve([]);
      try {
        const out = String(stdout).trim();
        const j = out ? JSON.parse(out) : [];
        resolve(Array.isArray(j) ? j : [j]);
      } catch (_) { resolve([]); }
    });
  });
}

module.exports = { driverAdvice, queryWindows, DRIVER_PAGES, CHIPS };
