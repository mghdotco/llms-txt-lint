# Changelog

## v1.0.0 — 2026-12-24

Initial release of **llms-txt-lint**.

- Zero-dependency CLI and Node.js library (`>=18.17.0`) with TypeScript declarations (`src/index.d.ts`).
- Full structural parser for `llms.txt` and `llms-full.txt` (single H1, summary blockquote, H2 sections, `## Optional`, fenced code blocks, balanced parentheses in URLs, BOM/CRLF/frontmatter).
- Optional `--check-links` reachability verification (`HEAD` with `GET` fallback).
- `text`, `json`, and `github` Actions annotation output formats, plus `--strict` mode.
