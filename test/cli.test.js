import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Writable } from 'node:stream';
import { runCli } from '../src/cli.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const binPath = path.join(rootDir, 'bin', 'llms-txt-lint.js');
const validExample = path.join(rootDir, 'examples', 'valid-llms.txt');
const issuesExample = path.join(rootDir, 'examples', 'issues-llms.txt');

function makeBufferStream() {
  let data = '';
  const stream = new Writable({
    write(chunk, _enc, cb) {
      data += chunk.toString('utf8');
      cb();
    },
  });
  return { stream, text: () => data };
}

test('CLI --help and --version exit 0', async () => {
  const helpOut = makeBufferStream();
  const helpErr = makeBufferStream();
  const helpCode = await runCli(['--help'], { stdout: helpOut.stream, stderr: helpErr.stream, isTTY: false });
  assert.equal(helpCode, 0);
  assert.match(helpOut.text(), /Usage:/);

  const verOut = makeBufferStream();
  const verCode = await runCli(['--version'], { stdout: verOut.stream, stderr: helpErr.stream, isTTY: false });
  assert.equal(verCode, 0);
  assert.match(verOut.text().trim(), /^\d+\.\d+\.\d+$/);
});

test('CLI passes valid example and emits clean JSON', async () => {
  const out = makeBufferStream();
  const err = makeBufferStream();
  const code = await runCli(['--strict', '--format', 'json', validExample], {
    stdout: out.stream,
    stderr: err.stream,
    isTTY: false,
  });
  assert.equal(code, 0);
  const parsed = JSON.parse(out.text());
  assert.equal(parsed.valid, true);
  assert.equal(parsed.stats.errorCount, 0);
  assert.equal(parsed.stats.warningCount, 0);
});

test('CLI fails issues example and emits GitHub Actions annotations', async () => {
  const out = makeBufferStream();
  const err = makeBufferStream();
  const code = await runCli(['--format', 'github', issuesExample], {
    stdout: out.stream,
    stderr: err.stream,
    isTTY: false,
  });
  assert.equal(code, 1);
  assert.match(out.text(), /::error file=.*line=.*::/);
  assert.match(out.text(), /::warning file=.*line=.*::/);
});

test('CLI rejects missing target and unsupported protocols with exit code 2', async () => {
  const out = makeBufferStream();
  const err = makeBufferStream();
  assert.equal(await runCli([], { stdout: out.stream, stderr: err.stream }), 2);
  assert.equal(await runCli(['file:///etc/passwd'], { stdout: out.stream, stderr: err.stream }), 2);
});

test('CLI binary runs via stdin', async () => {
  const validText = `# Stdin Site\n\n> Valid llms.txt document piped through standard input.\n\n## Docs\n\n- [Home](https://example.com): Homepage\n`;
  const child = execFileAsync(process.execPath, [binPath, '--strict', '-'], {
    cwd: rootDir,
  });
  child.child.stdin.end(validText);
  const { stdout } = await child;
  assert.match(stdout, /^PASS stdin/m);
});
