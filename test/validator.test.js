import test from 'node:test';
import assert from 'node:assert/strict';
import { checkLinks, detectMode, lintLlmsTxt } from '../src/validator.js';
import { formatResults } from '../src/formatter.js';

const VALID_SAMPLE = `# Acme Docs

> Acme provides cloud build tooling and API documentation for engineering teams.

## Documentation

- [Quickstart](https://acme.example/quickstart): First build in 5 minutes.
- [CLI Reference](https://acme.example/cli): Commands and flags.

## Optional

- [Release Notes](https://acme.example/releases): Version history.
`;

test('detectMode identifies llms-full.txt accurately', () => {
  assert.equal(detectMode('public/llms.txt'), 'index');
  assert.equal(detectMode('public/llms-full.txt'), 'full');
  assert.equal(detectMode('LLMS-FULL.TXT'), 'full');
  assert.equal(detectMode(undefined), 'index');
});

test('lintLlmsTxt passes cleanly on spec-compliant document', async () => {
  const result = await lintLlmsTxt(VALID_SAMPLE, { source: 'llms.txt', strict: true });
  assert.equal(result.valid, true);
  assert.equal(result.stats.errorCount, 0);
  assert.equal(result.stats.warningCount, 0);
  assert.equal(result.stats.sectionCount, 2);
  assert.equal(result.stats.linkCount, 3);
  assert.equal(result.stats.hasOptionalSection, true);
});

test('lintLlmsTxt flags empty document', async () => {
  const result = await lintLlmsTxt('   \n  ');
  assert.equal(result.valid, false);
  assert.equal(result.diagnostics[0].rule, 'non-empty');
});

test('lintLlmsTxt reports missing H1, duplicate H1, unsafe schemes, and duplicate URLs', async () => {
  const missingH1 = await lintLlmsTxt('> Summary\n\n## Docs\n\n- [Home](https://example.com): Home\n');
  assert.equal(missingH1.valid, false);
  assert.ok(missingH1.diagnostics.some((d) => d.rule === 'h1-required'));

  const problematic = `# Title

# Second Title

## Docs

- [Bad](javascript:alert(1)): XSS
- [One](https://example.com/a): First
- [Two](https://example.com/a): Duplicate
- [Rel](/guide.md): Relative
- Not a link
`;
  const result = await lintLlmsTxt(problematic);
  assert.equal(result.valid, false);
  const rules = new Set(result.diagnostics.map((d) => d.rule));
  assert.ok(rules.has('single-h1'));
  assert.ok(rules.has('summary-blockquote'));
  assert.ok(rules.has('link-url-safe'));
  assert.ok(rules.has('duplicate-url'));
  assert.ok(rules.has('link-url-absolute'));
  assert.ok(rules.has('list-item-link'));
});

test('lintLlmsTxt respects allowRelativeUrls, strict mode, and full mode', async () => {
  const relDoc = `# Title

> Clear description of the site and its key resources.

## Docs

- [Guide](/docs/guide.md): Relative link
`;
  const relaxed = await lintLlmsTxt(relDoc, { allowRelativeUrls: true, strict: true });
  assert.equal(relaxed.valid, true);

  const warned = await lintLlmsTxt(relDoc, { strict: true });
  assert.equal(warned.valid, false);

  const fullDoc = `# Complete Guide

> Full consolidated documentation for LLM ingestion and analysis.

## Overview

### Subtopic Heading

Long prose paragraph with details.
`;
  const fullRes = await lintLlmsTxt(fullDoc, { mode: 'full', strict: true });
  assert.equal(fullRes.valid, true);
});

test('lintLlmsTxt enforces maxBytes limit', async () => {
  const result = await lintLlmsTxt(VALID_SAMPLE, { maxBytes: 50 });
  assert.ok(result.diagnostics.some((d) => d.rule === 'max-file-size'));
});

test('checkLinks performs HEAD->GET fallback and reports broken links', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method });
    if (url === 'https://ok.example/page') {
      return new Response('', { status: 200 });
    }
    if (url === 'https://fallback.example/page') {
      return new Response('', { status: init.method === 'HEAD' ? 405 : 200 });
    }
    return new Response('', { status: 404 });
  };

  const diagnostics = await checkLinks(
    [
      { url: 'https://ok.example/page', line: 5 },
      { url: 'https://fallback.example/page', line: 6 },
      { url: 'https://broken.example/missing', line: 7 },
      { url: 'https://ok.example/page', line: 8 }, // duplicate should be skipped
    ],
    { fetchImpl: mockFetch, concurrency: 2 }
  );

  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].line, 7);
  assert.equal(diagnostics[0].severity, 'error');
  assert.equal(
    calls.filter((c) => c.url === 'https://ok.example/page').length,
    1,
    'duplicate URL should only be checked once'
  );
  assert.ok(
    calls.some((c) => c.url === 'https://fallback.example/page' && c.method === 'GET'),
    '405 on HEAD should fall back to GET'
  );
});

test('emits estimatedTokens, flags scheme-relative URLs, and formats SARIF v2.1.0', async () => {
  const sample = `# Site\n\n> Comprehensive docs for developers and AI search systems.\n\n## Docs\n\n- [CDN](//cdn.example/guide): Protocol-relative link\n`;
  const result = await lintLlmsTxt(sample, { source: 'llms.txt' });
  assert.ok(result.stats.estimatedTokens > 0);
  assert.ok(result.diagnostics.some((d) => d.rule === 'prefer-https'));

  const sarif = JSON.parse(formatResults([result], 'sarif'));
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.name, 'llms-txt-lint');
  assert.ok(sarif.runs[0].results.some((r) => r.ruleId === 'prefer-https'));
});
