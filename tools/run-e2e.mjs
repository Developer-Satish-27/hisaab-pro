import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';

const PORT = 4173;
const URL = `http://127.0.0.1:${PORT}`;

function waitForServer(timeoutMs = 30_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(URL, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Preview server did not start within ${timeoutMs}ms`));
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}

async function main() {
  const viteBin = path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { stdio: 'pipe', windowsHide: true }
  );

  preview.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });

  let exitCode = 1;
  try {
    await waitForServer();
    const pwCli = path.resolve(process.cwd(), 'node_modules/@playwright/test/cli.js');
    exitCode = await new Promise((resolve) => {
      const child = spawn(process.execPath, [pwCli, 'test', ...process.argv.slice(2)], {
        stdio: 'inherit',
        env: { ...process.env, PW_EXTERNAL_SERVER: '1' },
      });
      child.on('exit', (code) => resolve(code ?? 1));
    });
  } finally {
    if (!preview.killed) {
      preview.kill('SIGKILL');
    }
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
