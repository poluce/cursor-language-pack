#!/usr/bin/env node
/**
 * Apply the interface translation after Cursor has fully quit, then reopen it.
 *
 * The extension starts this as a detached process and quits Cursor. Patching the
 * application files while Cursor is running is refused by the installer.
 *
 *   node scripts/apply-when-ready.mjs --dir="E:\Cursor" --locale=zh-cn --relaunch="E:\Cursor\Cursor.exe"
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appProcesses } from './lib/install-maintenance.mjs';

const LOCALES = new Set(['zh-cn', 'zh-tw', 'ja']);

export function parseApplyArgs(argv) {
  const flags = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const equal = arg.indexOf('=');
    if (equal < 0) continue;
    flags[arg.slice(2, equal)] = arg.slice(equal + 1);
  }
  return flags;
}

/** resources/app is two levels below the directory --dir expects. */
export function installRootFromAppRoot(appRoot) {
  return path.resolve(appRoot, '..', '..');
}

export function relaunchExecutable(installRoot, platform = process.platform) {
  if (platform === 'win32') return path.join(installRoot, 'Cursor.exe');
  if (platform === 'darwin') return path.join(installRoot, 'MacOS', 'Cursor');
  return path.join(installRoot, 'cursor');
}

export async function waitForAppExit(installRoot, {
  timeoutMs = 180000,
  intervalMs = 1000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  processes = (root) => appProcesses('cursor', root),
  now = Date.now
} = {}) {
  const deadline = now() + timeoutMs;
  for (;;) {
    const result = processes(installRoot);
    if (result.checked && result.pids.length === 0) return { ok: true };
    if (now() >= deadline) return { ok: false, pids: result.pids ?? [] };
    await sleep(intervalMs);
  }
}

function logLine(file, message) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${new Date().toISOString()} ${message}\n`, 'utf8');
}

function translateScript() {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), 'translate-install.mjs');
}

export function runTranslate(installRoot, locale, { execPath = process.execPath, run = spawnSync } = {}) {
  return run(execPath, [
    translateScript(),
    `--dir=${installRoot}`,
    `--locale=${locale}`,
    '--extension=false'
  ], { stdio: 'inherit', windowsHide: true });
}

function reopen(executable) {
  if (!executable || !fs.existsSync(executable)) return false;
  const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return true;
}

async function main() {
  const flags = parseApplyArgs(process.argv.slice(2));
  const logFile = flags.log || path.join(
    process.env.USERPROFILE || process.env.HOME || process.cwd(),
    '.cursor',
    'cursor-language-pack-apply.log'
  );
  const installRoot = flags.dir ? path.resolve(flags.dir) : '';
  const locale = flags.locale || '';
  const relaunch = flags.relaunch || relaunchExecutable(installRoot);
  if (!installRoot || !LOCALES.has(locale)) {
    logLine(logFile, '缺少 --dir 或 --locale。');
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(path.join(installRoot, 'resources', 'app', 'package.json'))) {
    logLine(logFile, `不是 Cursor 安装目录：${installRoot}`);
    process.exitCode = 1;
    return;
  }
  logLine(logFile, `等待 Cursor 退出：${installRoot}`);
  const ready = await waitForAppExit(installRoot);
  if (!ready.ok) {
    logLine(logFile, 'Cursor 仍在运行，已停止。请完全退出后重新点击「应用界面翻译」。');
    process.exitCode = 1;
    return;
  }
  const result = runTranslate(installRoot, locale);
  const status = result.status ?? 1;
  logLine(logFile, `翻译进程退出码 ${status}`);
  if (!reopen(relaunch)) logLine(logFile, `未能重新打开：${relaunch}`);
  process.exitCode = status;
}

const isDirectRun = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) await main();
