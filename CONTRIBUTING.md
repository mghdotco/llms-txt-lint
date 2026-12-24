# Contributing to llms-txt-lint

Contributions, bug reports, and new `llmstxt.org` rule suggestions are welcome!

## Development Setup

1. Install Node.js `>=18.17.0`.
2. Fork and clone the repository.
3. Run tests and example checks:
   ```bash
   npm test
   npm run lint:examples
   ```

## Guidelines

- Keep runtime dependencies at zero (`dependencies` omitted in `package.json`).
- Add unit or CLI tests for every new rule, parser fix, or flag.
- Keep `src/index.d.ts` aligned with any public API changes.
