import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = fileURLToPath(new URL('../extension/', import.meta.url));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const { version } = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
if (!/^\d+(?:\.\d+){0,3}$/.test(version)) throw new Error('Invalid extension version');

mkdirSync(dist, { recursive: true });
const scratch = mkdtempSync(join(dist, '.package-'));
const temporary = join(scratch, 'extension.zip');
const output = join(dist, `lumahush-${version}.zip`);
try {
  execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    "Compress-Archive -Path '.\\*' -DestinationPath $env:LUMAHUSH_PACKAGE_ZIP -ErrorAction Stop",
  ], { cwd: extension, env: { ...process.env, LUMAHUSH_PACKAGE_ZIP: temporary }, stdio: 'inherit' });
  renameSync(temporary, output);
  process.stdout.write(`${output}\n`);
} finally {
  rmSync(temporary, { force: true });
  rmdirSync(scratch);
}
