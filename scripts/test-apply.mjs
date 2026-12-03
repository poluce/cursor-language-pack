import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import {
  installRootFromAppRoot,
  parseApplyArgs,
  relaunchExecutable,
  waitForAppExit
} from './apply-when-ready.mjs';

test('install root is the directory that contains resources/app', () => {
  assert.equal(
    installRootFromAppRoot(path.join('E:', 'CodeSoftware', 'cursor', 'resources', 'app')),
    path.resolve(path.join('E:', 'CodeSoftware', 'cursor'))
  );
  assert.equal(
    installRootFromAppRoot('/Applications/Cursor.app/Contents/Resources/app'),
    path.resolve('/Applications/Cursor.app/Contents')
  );
});

test('relaunch uses the platform executable', () => {
  assert.equal(relaunchExecutable('E:\\Cursor', 'win32'), path.join('E:\\Cursor', 'Cursor.exe'));
  assert.equal(relaunchExecutable('/Applications/Cursor.app/Contents', 'darwin'),
    path.join('/Applications/Cursor.app/Contents', 'MacOS', 'Cursor'));
  assert.equal(relaunchExecutable('/usr/share/cursor', 'linux'), path.join('/usr/share/cursor', 'cursor'));
});

test('parse only flag assignments', () => {
  assert.deepEqual(parseApplyArgs(['--dir=E:\\Cursor', '--locale=zh-cn', 'extra']), {
    dir: 'E:\\Cursor',
    locale: 'zh-cn'
  });
});

test('wait until no Cursor process remains, then stop at the deadline', async () => {
  let clock = 0;
  const ready = await waitForAppExit('E:\\Cursor', {
    timeoutMs: 30,
    intervalMs: 10,
    now: () => clock,
    sleep: async () => { clock += 10; },
    processes: () => ({ checked: true, pids: clock < 20 ? [4] : [] })
  });
  assert.equal(ready.ok, true);

  clock = 0;
  const stuck = await waitForAppExit('E:\\Cursor', {
    timeoutMs: 20,
    intervalMs: 10,
    now: () => clock,
    sleep: async () => { clock += 10; },
    processes: () => ({ checked: true, pids: [4] })
  });
  assert.equal(stuck.ok, false);
});
