import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

console.log('===============================================');
console.log('  通知秒懂工坊 · NoticeVisual 正在启动...');
console.log('  网页地址: http://localhost:5173');
console.log('  MP4 渲染服务: http://localhost:3456');
console.log('===============================================');

const serverProc = spawn(process.execPath, [path.join(ROOT, 'server', 'render-server.mjs')], {
  cwd: ROOT,
  stdio: 'inherit',
});

const webProc = spawn(npmCmd, ['run', 'dev:web'], {
  cwd: ROOT,
  stdio: 'inherit',
  shell: isWin,
});

function cleanup() {
  serverProc.kill();
  webProc.kill();
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
