import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { formatResults } from './formatter.js';
import { lintLlmsTxt } from './validator.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');

const HELP_TEXT = `llms-txt-lint v${pkg.version}
Zero-dependency linter for llms.txt and llms-full.txt discovery files.

Usage:
  llms-txt-lint [options] <file | url | ->...

Options:
  --format <text|json|github|sarif>  Output format (default: text)
  --mode <index|full>          Override auto-detected document mode
  --strict                     Fail (exit code 1) on warnings as well as errors
  --allow-relative             Do not warn about relative URLs
  --check-links                Verify http/https URL reachability via fetch
  --timeout <ms>               Request timeout for --check-links / URLs (default: 8000)
  --max-size <bytes>           Override recommended max file size
  --no-color                   Disable ANSI color output
  -h, --help                   Show this help message
  -v, --version                Print version number

Examples:
  llms-txt-lint ./llms.txt
  llms-txt-lint --strict --format json ./public/llms.txt
  llms-txt-lint --check-links https://example.com/llms.txt
  cat llms.txt | llms-txt-lint -

Built by MGH.CO — https://mghdotco.ir
`;

/**
 * Parse CLI arguments without external dependencies.
 *
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const options = {
    format: 'text',
    mode: undefined,
    strict: false,
    allowRelativeUrls: false,
    checkLinks: false,
    timeoutMs: 8000,
    maxBytes: undefined,
    color: true,
    help: false,
    version: false,
    targets: [],
  };

  let positionalOnly = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (positionalOnly || arg === '-' || !arg.startsWith('-')) {
      options.targets.push(arg);
      continue;
    }

    if (arg === '--') {
      positionalOnly = true;
      continue;
    }

    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '-v' || arg === '--version') {
      options.version = true;
    } else if (arg === '--strict') {
      options.strict = true;
    } else if (arg === '--allow-relative') {
      options.allowRelativeUrls = true;
    } else if (arg === '--check-links') {
      options.checkLinks = true;
    } else if (arg === '--no-color') {
      options.color = false;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const value = arg.includes('=') ? arg.slice('--format='.length) : argv[++i];
      if (!['text', 'json', 'github', 'sarif'].includes(value)) {
        throw new Error(`Invalid --format "${value}". Expected text, json, github, or sarif.`);
      }
      options.format = value;
    } else if (arg === '--mode' || arg.startsWith('--mode=')) {
      const value = arg.includes('=') ? arg.slice('--mode='.length) : argv[++i];
      if (!['index', 'full'].includes(value)) {
        throw new Error(`Invalid --mode "${value}". Expected index or full.`);
      }
      options.mode = value;
    } else if (arg === '--timeout' || arg.startsWith('--timeout=')) {
      const raw = arg.includes('=') ? arg.slice('--timeout='.length) : argv[++i];
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) {
        throw new Error(`Invalid --timeout "${raw}". Expected a positive number of milliseconds.`);
      }
      options.timeoutMs = num;
    } else if (arg === '--max-size' || arg.startsWith('--max-size=')) {
      const raw = arg.includes('=') ? arg.slice('--max-size='.length) : argv[++i];
      const num = Number(raw);
      if (!Number.isFinite(num) || num <= 0) {
        throw new Error(`Invalid --max-size "${raw}". Expected a positive byte limit.`);
      }
      options.maxBytes = num;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function loadTarget(target, timeoutMs) {
  if (target === '-') {
    return { source: 'stdin', content: await readStdin() };
  }

  if (/^https?:\/\//i.test(target)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(target, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': `llms-txt-lint/${pkg.version} (+https://mghdotco.ir)` },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} while fetching ${target}`);
      }
      return { source: target, content: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]+:\/\//.test(target)) {
    throw new Error(`Unsupported URL protocol in "${target}". Only http:// and https:// are allowed.`);
  }

  return { source: target, content: await readFile(target, 'utf8') };
}

/**
 * Execute the CLI with injectable streams for testing.
 *
 * @param {string[]} argv
 * @param {{ stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream, isTTY?: boolean }} [io]
 * @returns {Promise<number>}
 */
export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const isTTY = io.isTTY ?? Boolean(process.stdout.isTTY);

  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 2;
  }

  if (opts.help) {
    stdout.write(HELP_TEXT);
    return 0;
  }
  if (opts.version) {
    stdout.write(`${pkg.version}\n`);
    return 0;
  }

  if (opts.targets.length === 0) {
    stderr.write('Error: Please specify at least one file path, URL, or "-" for stdin.\nRun with --help for usage.\n');
    return 2;
  }

  const results = [];
  for (const target of opts.targets) {
    try {
      const { source, content } = await loadTarget(target, opts.timeoutMs);
      const res = await lintLlmsTxt(content, {
        source,
        mode: opts.mode,
        strict: opts.strict,
        maxBytes: opts.maxBytes,
        allowRelativeUrls: opts.allowRelativeUrls,
        checkLinks: opts.checkLinks,
        timeoutMs: opts.timeoutMs,
      });
      results.push(res);
    } catch (err) {
      stderr.write(`Error reading "${target}": ${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }

  const color = opts.color && isTTY && !process.env.NO_COLOR;
  const output = formatResults(results, opts.format, { color });
  if (output) {
    stdout.write(`${output}\n`);
  }

  return results.every((r) => r.valid) ? 0 : 1;
}
