const test = require('node:test');
const assert = require('node:assert/strict');
const { driverAdvice, DRIVER_PAGES } = require('../src/usbdriver.js');

// What Get-PnpDevice reported on a PC with a CH340K controller plugged in and
// no WCH driver installed (2026-12-15), and the same PC after installing it.
const CH340K_NO_DRIVER = { InstanceId: 'USB\\VID_1A86&PID_7522\\5&E827188&0&6', Status: 'Error', Problem: 28 };
const CH340K_WORKING = { InstanceId: 'USB\\VID_1A86&PID_7522\\5&E827188&0&6', Status: 'OK', Problem: 0 };

test('CH340K with no driver: names the chip and WCH CH341SER', () => {
  const a = driverAdvice([CH340K_NO_DRIVER]);
  assert.equal(a.kind, 'driver');
  assert.equal(a.chip, 'WCH CH340K');
  assert.equal(a.driver, 'WCH CH341SER');
  assert.equal(a.url, 'https://www.wch-ic.com/downloads/CH341SER_EXE.html');
  assert.equal(a.problem, 28);
  assert.equal(a.id, '1A86:7522');
});

test('a single device (ConvertTo-Json gives an object, not a list) works too', () => {
  assert.equal(driverAdvice(CH340K_NO_DRIVER).kind, 'driver');
});

test('nothing to say when the chip works, nothing is plugged in, or the chip is not ours', () => {
  assert.equal(driverAdvice([CH340K_WORKING]), null);
  assert.equal(driverAdvice([]), null);
  assert.equal(driverAdvice(null), null);
  assert.equal(driverAdvice([{ InstanceId: 'USB\\VID_046D&PID_C52B\\1', Status: 'Error', Problem: 28 }]), null);
});

test('each chip family gets its own driver', () => {
  const pick = (id, problem = 28) => driverAdvice([{ InstanceId: 'USB\\' + id + '\\1', Status: 'Error', Problem: problem }]);
  assert.equal(pick('VID_1A86&PID_7523').driver, 'WCH CH341SER');
  assert.equal(pick('VID_1A86&PID_55D4').driver, 'WCH CH343SER');
  assert.equal(pick('VID_10C4&PID_EA60').driver, 'Silicon Labs CP210x');
  assert.equal(pick('VID_0403&PID_6001').driver, 'FTDI VCP');
  // Espressif's own USB uses Windows' built-in driver: no download to offer.
  assert.equal(pick('VID_303A&PID_1001').kind, 'device');
  assert.equal(pick('VID_303A&PID_1001').url, null);
});

test('a problem that is not about the driver says so, without a download', () => {
  const a = driverAdvice([{ InstanceId: 'USB\\VID_1A86&PID_7522\\1', Status: 'Error', Problem: 10 }]);
  assert.equal(a.kind, 'device');
  assert.equal(a.url, null);
  assert.equal(a.problem, 10);
});

test('a missing driver wins over another device that only has a problem', () => {
  const a = driverAdvice([
    { InstanceId: 'USB\\VID_10C4&PID_EA60\\1', Status: 'Error', Problem: 10 },
    CH340K_NO_DRIVER,
  ]);
  assert.equal(a.chip, 'WCH CH340K');
});

test('every download page is an https vendor page the window may open', () => {
  for (const url of DRIVER_PAGES) assert.match(url, /^https:\/\/(www\.wch-ic\.com|www\.silabs\.com|ftdichip\.com)\//);
});

test('test mode sample matches what a real CH340K with no driver produces', async () => {
  const Demo = await import('../src/demo.js');
  const sample = Demo.CASES.find(c => c.id === 'nodriver');
  assert.deepEqual(sample.usbAdvice, driverAdvice([CH340K_NO_DRIVER]));
});
