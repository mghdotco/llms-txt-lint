import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeadingLink, parseLlmsTxt } from '../src/parser.js';

test('parseLeadingLink supports standard links and descriptions', () => {
  const parsed = parseLeadingLink('[Docs](https://example.com/docs): Main documentation');
  assert.deepEqual(parsed, {
    title: 'Docs',
    url: 'https://example.com/docs',
    rest: ': Main documentation',
    raw: '[Docs](https://example.com/docs)',
  });
});

test('parseLeadingLink handles balanced parentheses and angle-bracket URLs', () => {
  const wiki = parseLeadingLink('[Node](https://en.wikipedia.org/wiki/Node.js_(runtime)): Wiki');
  assert.equal(wiki?.url, 'https://en.wikipedia.org/wiki/Node.js_(runtime)');

  const angled = parseLeadingLink('[Spec](<https://example.com/a_(b)>): Spec');
  assert.equal(angled?.url, 'https://example.com/a_(b)');
});

test('parseLeadingLink returns null for non-links and unclosed syntax', () => {
  assert.equal(parseLeadingLink('Plain text'), null);
  assert.equal(parseLeadingLink('[Unclosed](https://example.com'), null);
  assert.equal(parseLeadingLink('[No url] text'), null);
});

test('parseLlmsTxt extracts H1, multiline blockquote, sections, and ignores fenced code blocks', () => {
  const input = [
    '# Demo Project',
    '',
    '> First summary line.',
    '> Second summary line.',
    '',
    '```markdown',
    '# Not a real H1',
    '## Not a real section',
    '- [Fake](https://fake.example)',
    '```',
    '',
    '## Docs',
    '',
    '- [API](https://example.com/api): REST reference',
    '',
    '## Optional',
    '',
    '- [Changelog](https://example.com/changelog): Release history',
  ].join('\n');

  const doc = parseLlmsTxt(input);
  assert.equal(doc.h1Headings.length, 1);
  assert.equal(doc.h1Headings[0].text, 'Demo Project');
  assert.equal(doc.summaryBlockquote?.text, 'First summary line. Second summary line.');
  assert.equal(doc.sections.length, 2);
  assert.equal(doc.sections[0].title, 'Docs');
  assert.equal(doc.sections[1].isOptional, true);
  assert.equal(doc.links.length, 2);
  assert.equal(doc.unclosedFence, false);
});

test('parseLlmsTxt detects BOM, CRLF, frontmatter, and unclosed code fences', () => {
  const input = '\uFEFF---\ntitle: Demo\n---\r\n# Demo\r\n```txt\r\nnever closed';
  const doc = parseLlmsTxt(input);
  assert.equal(doc.hasBom, true);
  assert.equal(doc.hasCrlf, true);
  assert.equal(doc.hasFrontmatter, true);
  assert.equal(doc.unclosedFence, true);
});
