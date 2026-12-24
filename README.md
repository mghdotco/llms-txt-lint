# llms-txt-lint

Zero-dependency CLI and Node.js linter for **`llms.txt`** and **`llms-full.txt`** AI-search (GEO/AEO) discovery files based on the [llmstxt.org](https://llmstxt.org) specification.

[![CI](https://github.com/mghdotco/llms-txt-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/mghdotco/llms-txt-lint/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >=18.17](https://img.shields.io/badge/node-%3E%3D18.17-339933.svg)](https://nodejs.org)

Built and maintained by **[MGH.CO](https://mghdotco.ir)** — Custom web development, technical SEO, Core Web Vitals, and AI-search (GEO/AEO) optimization.

## Why?

`llms.txt` helps AI assistants and retrieval systems discover your highest-signal documentation and pages. Broken syntax, missing summaries, unsafe schemes, duplicate URLs, or oversized index files weaken AI discoverability. `llms-txt-lint` catches those issues locally or in CI with zero runtime dependencies.

## Features

- **Zero dependencies** — uses only built-in Node.js APIs (`>=18.17.0`).
- **Spec-aligned static rules** — checks single H1, summary blockquote, H2 file-list sections, `## Optional`, link syntax, duplicate sections/URLs, raw HTML, frontmatter, UTF-8 BOM, unclosed code fences, and size budgets.
- **Auto-detects `llms-full.txt`** — relaxes strict index-only rules (such as H3+ subheadings and size budget) when linting consolidated docs.
- **Optional live link checking** (`--check-links`) — concurrent `HEAD` probes with `GET` fallback and configurable timeouts.
- **CI-ready outputs** — supports `text`, `json`, and `github` (GitHub Actions workflow annotations).
- **Flexible inputs** — local files, remote `http(s)://` URLs, or stdin (`-`).
- **TypeScript declarations included** (`src/index.d.ts`).

## Quick Start

Run directly with Node.js (or clone and link):

```bash
# Lint a local file
node ./bin/llms-txt-lint.js ./examples/valid-llms.txt

# Strict mode (fail on warnings) with JSON output
node ./bin/llms-txt-lint.js --strict --format json ./llms.txt

# Check a live website's llms.txt including URL reachability
node ./bin/llms-txt-lint.js --check-links https://example.com/llms.txt

# Read from stdin
cat llms.txt | node ./bin/llms-txt-lint.js -

# Emit GitHub Actions annotations
node ./bin/llms-txt-lint.js --format github ./public/llms.txt
```

## CLI Options

| Flag | Description |
| --- | --- |
| `--format <text\|json\|github>` | Output format (default: `text`) |
| `--mode <index\|full>` | Override auto-detected document mode (`llms-full.txt` defaults to `full`) |
| `--strict` | Treat warnings as failures (exit code `1`) |
| `--allow-relative` | Allow relative URLs without warnings |
| `--check-links` | Check `http://` and `https://` URLs for reachability |
| `--timeout <ms>` | Network timeout in milliseconds (default: `8000`) |
| `--max-size <bytes>` | Override recommended file size budget |
| `--no-color` | Disable ANSI colors |
| `-h, --help` | Display help |
| `-v, --version` | Display version |

**Exit codes:** `0` valid, `1` lint failure, `2` invalid CLI usage or I/O/network error reading target.

## Programmatic Usage

```js
import { lintLlmsTxt } from './src/index.js';

const result = await lintLlmsTxt(markdown, {
  source: 'public/llms.txt',
  strict: true,
  checkLinks: false,
});

console.log(result.valid, result.stats, result.diagnostics);
```

## Key Lint Rules

| Rule | Severity | Description |
| --- | --- | --- |
| `non-empty` | error | Rejects empty documents |
| `h1-required` | error | Requires a `# Title` H1 heading |
| `single-h1` | error (`warning` in full mode) | Disallows multiple H1 headings |
| `h1-first` | warning | Expects H1 to be the first content element |
| `summary-blockquote` | warning | Recommends a `> Summary` blockquote before the first H2 |
| `heading-level` | warning | Flags H3+ headings in `index` mode |
| `sections-recommended` | warning | Recommends H2 file-list sections |
| `list-item-link` | warning | Ensures bullet items in H2 sections start with Markdown links |
| `link-url-safe` | error | Rejects `javascript:`, `data:`, and `vbscript:` URLs |
| `link-url-valid` | error | Rejects malformed URLs or unencoded spaces |
| `link-url-absolute` | warning | Prefers absolute `https://` URLs unless `--allow-relative` is set |
| `duplicate-url` | warning | Flags duplicate links across entries |
| `duplicate-section` | warning | Flags duplicate H2 headings |
| `no-raw-html` | warning | Flags raw HTML tags outside inline code / code fences |
| `max-file-size` | warning | Warns when index files exceed 100 KB (2 MB for `full` mode) |
| `link-reachable` | error/warning | Enabled with `--check-links`; flags 4xx/5xx or unreachable URLs |

## Development

```bash
npm test
npm run lint:examples
```

## License

[MIT](./LICENSE) © 2026 [MGH.CO](https://mghdotco.ir) — Need a technical SEO, Core Web Vitals, or GEO/AEO audit? Visit [mghdotco.ir/audit](https://mghdotco.ir/audit/).
