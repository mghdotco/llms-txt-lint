# Security Policy

## Reporting a Vulnerability

Please report suspected security issues privately via GitHub Security Advisories for `mghdotco/llms-txt-lint` or via [mghdotco.ir](https://mghdotco.ir).

## Security Notes

- Zero third-party runtime dependencies.
- CLI target fetching and `--check-links` only allow `http://` and `https://` URLs with explicit request timeouts.
- Unsafe URL schemes (`javascript:`, `data:`, `vbscript:`) are flagged as lint errors.
