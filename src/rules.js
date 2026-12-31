/**
 * Lint rules aligned with the llmstxt.org specification and AI-search (GEO/AEO) best practices.
 */

const UNSAFE_PROTOCOLS = new Set(['javascript:', 'data:', 'vbscript:']);
const DEFAULT_MAX_BYTES_INDEX = 100 * 1024; // 100 KB
const DEFAULT_MAX_BYTES_FULL = 2 * 1024 * 1024; // 2 MB

/**
 * @typedef {'error' | 'warning' | 'info'} Severity
 * @typedef {{ rule: string, severity: Severity, message: string, line: number }} Diagnostic
 */

/**
 * Check whether a URL string is absolute http/https, unsafe, relative, or malformed.
 *
 * @param {string} rawUrl
 * @returns {{ kind: 'absolute' | 'relative' | 'unsafe' | 'empty' | 'invalid', parsed?: URL, reason?: string }}
 */
export function classifyUrl(rawUrl) {
  if (!rawUrl || rawUrl.trim() === '') {
    return { kind: 'empty', reason: 'Link URL is empty.' };
  }
  const trimmed = rawUrl.trim();
  if (/\s/.test(trimmed)) {
    return { kind: 'invalid', reason: `URL contains unencoded whitespace: "${trimmed}".` };
  }

  // Handle scheme-relative URLs
  if (trimmed.startsWith('//')) {
    try {
      const parsed = new URL(`https:${trimmed}`);
      return { kind: 'absolute', parsed };
    } catch {
      return { kind: 'invalid', reason: `Malformed scheme-relative URL: "${trimmed}".` };
    }
  }

  // Detect explicit URL schemes
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (UNSAFE_PROTOCOLS.has(scheme)) {
      return { kind: 'unsafe', reason: `Unsafe URL scheme "${scheme}" is not allowed.` };
    }
    if (scheme !== 'http:' && scheme !== 'https:') {
      return { kind: 'invalid', reason: `Expected http:// or https:// URL, found "${scheme}".` };
    }
    try {
      const parsed = new URL(trimmed);
      return { kind: 'absolute', parsed };
    } catch {
      return { kind: 'invalid', reason: `Malformed URL: "${trimmed}".` };
    }
  }

  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return { kind: 'relative' };
  }

  // Bare relative file path such as "docs/guide.md"
  return { kind: 'relative' };
}

/**
 * Evaluate all static lint rules against a parsed document.
 *
 * @param {ReturnType<import('./parser.js').parseLlmsTxt>} doc
 * @param {{ mode?: 'index' | 'full', maxBytes?: number, allowRelativeUrls?: boolean }} options
 * @returns {Diagnostic[]}
 */
export function runStaticRules(doc, options = {}) {
  const mode = options.mode === 'full' ? 'full' : 'index';
  const maxBytes =
    typeof options.maxBytes === 'number' && options.maxBytes > 0
      ? options.maxBytes
      : mode === 'full'
        ? DEFAULT_MAX_BYTES_FULL
        : DEFAULT_MAX_BYTES_INDEX;
  const allowRelativeUrls = Boolean(options.allowRelativeUrls);

  /** @type {Diagnostic[]} */
  const diagnostics = [];

  const push = (rule, severity, message, line = 1) => {
    diagnostics.push({ rule, severity, message, line });
  };

  // 1. Empty file
  if (doc.byteSize === 0 || doc.lineCount === 0 || doc.firstContentLine === null) {
    push('non-empty', 'error', 'Document is empty.', 1);
    return diagnostics;
  }

  // 2. Encoding / formatting hints
  if (doc.hasBom) {
    push('no-utf8-bom', 'warning', 'File starts with a UTF-8 BOM; save as plain UTF-8 without BOM.', 1);
  }
  if (doc.hasFrontmatter) {
    push(
      'no-frontmatter',
      'warning',
      'YAML frontmatter detected; llmstxt.org expects the file to start directly with an H1 heading.',
      1
    );
  }
  if (doc.unclosedFence) {
    push('closed-code-fence', 'error', 'Unclosed fenced code block detected.', doc.lineCount);
  }

  // 3. File size budget
  if (doc.byteSize > maxBytes) {
    const kb = (doc.byteSize / 1024).toFixed(1);
    const limitKb = (maxBytes / 1024).toFixed(1);
    const hint =
      mode === 'index'
        ? ' Consider moving long-form content to llms-full.txt.'
        : ' Consider splitting documentation into topic-specific files.';
    push('max-file-size', 'warning', `File size (${kb} KB) exceeds recommended limit (${limitKb} KB).${hint}`, 1);
  }

  // 4. H1 heading rules (required by spec)
  if (doc.h1Headings.length === 0) {
    push('h1-required', 'error', 'Missing required H1 heading (`# Site or Project Name`).', 1);
  } else {
    const primaryH1 = doc.h1Headings[0];
    if (!primaryH1.text) {
      push('h1-non-empty', 'error', 'Primary H1 heading is empty.', primaryH1.line);
    }
    if (doc.firstContentLine !== primaryH1.line) {
      push(
        'h1-first',
        'warning',
        'The H1 heading should be the first content element in the file.',
        primaryH1.line
      );
    }
    if (doc.h1Headings.length > 1) {
      for (const extra of doc.h1Headings.slice(1)) {
        push(
          'single-h1',
          mode === 'full' ? 'warning' : 'error',
          `Found additional H1 heading "# ${extra.text}"; llms.txt should contain exactly one H1.`,
          extra.line
        );
      }
    }
  }

  // 5. Summary blockquote (strongly recommended immediately after H1)
  if (!doc.summaryBlockquote) {
    push(
      'summary-blockquote',
      'warning',
      'Missing summary blockquote (`> Short description...`) between the H1 heading and the first H2 section.',
      doc.h1Headings[0]?.line ?? 1
    );
  } else if (!doc.summaryBlockquote.text) {
    push(
      'summary-blockquote-non-empty',
      'warning',
      'Summary blockquote is empty.',
      doc.summaryBlockquote.line
    );
  } else if (doc.summaryBlockquote.text.length < 20) {
    push(
      'summary-length',
      'info',
      'Summary blockquote is very short; include key context to help LLMs interpret the site.',
      doc.summaryBlockquote.line
    );
  } else if (doc.summaryBlockquote.text.length > 600) {
    push(
      'summary-length',
      'info',
      'Summary blockquote is quite long (> 600 chars); consider keeping the blockquote concise and moving details into prose.',
      doc.summaryBlockquote.line
    );
  }

  // 6. Disallow non-H1/H2 headings in index mode
  if (mode === 'index') {
    const firstH2Line = doc.sections[0]?.line ?? Infinity;
    for (const heading of doc.headings) {
      if (heading.level >= 3) {
        push(
          'heading-level',
          'warning',
          `Unexpected H${heading.level} heading "${heading.text}"; llms.txt uses only H1 (title) and H2 (sections). Use --mode full for llms-full.txt.`,
          heading.line
        );
      } else if (heading.level === 2 && heading.line < (doc.h1Headings[0]?.line ?? 0)) {
        push(
          'h2-after-h1',
          'error',
          `H2 section "${heading.text}" appears before the H1 heading.`,
          heading.line
        );
      } else if (heading.level === 1 && heading.line > firstH2Line) {
        // Already reported by single-h1
      }
    }
  }

  // 7. Sections & list entries
  if (mode === 'index' && doc.sections.length === 0) {
    push(
      'sections-recommended',
      'warning',
      'No H2 (`## Section`) file-list sections found. Group curated links under descriptive H2 headings.',
      doc.lineCount
    );
  }

  const seenSectionTitles = new Map();
  for (const section of doc.sections) {
    if (!section.title) {
      push('section-non-empty', 'error', 'H2 section heading is empty.', section.line);
      continue;
    }

    if (seenSectionTitles.has(section.normalizedTitle)) {
      push(
        'duplicate-section',
        'warning',
        `Duplicate H2 section "${section.title}" (first declared on line ${seenSectionTitles.get(section.normalizedTitle)}).`,
        section.line
      );
    } else {
      seenSectionTitles.set(section.normalizedTitle, section.line);
    }

    if (mode === 'index' && section.entries.length === 0) {
      push(
        'empty-section',
        'warning',
        `Section "${section.title}" contains no link list items.`,
        section.line
      );
    }

    for (const entry of section.entries) {
      if (mode === 'index' && entry.bullet !== '-') {
        push(
          'bullet-style',
          'info',
          `Use "-" for list items to match llmstxt.org examples (found "${entry.bullet}").`,
          entry.line
        );
      }

      if (mode === 'index' && !entry.link) {
        push(
          'list-item-link',
          'warning',
          `List item in "${section.title}" does not start with a Markdown link ([Title](URL)).`,
          entry.line
        );
        continue;
      }

      if (entry.link && entry.link.rest.trim() !== '' && !entry.hasColonSeparator) {
        push(
          'link-description-colon',
          'info',
          `Add a colon between the link and its description: \`- [${entry.link.title}](${entry.link.url}): Description\`.`,
          entry.line
        );
      }
    }
  }

  // 8. Validate all links
  const seenUrls = new Map();
  for (const link of doc.links) {
    if (!link.title) {
      push('link-title-required', 'error', `Markdown link is missing a title for URL "${link.url}".`, link.line);
    }

    const urlStatus = classifyUrl(link.url);
    if (urlStatus.kind === 'empty') {
      push('link-url-required', 'error', urlStatus.reason, link.line);
      continue;
    }
    if (urlStatus.kind === 'unsafe') {
      push('link-url-safe', 'error', urlStatus.reason, link.line);
      continue;
    }
    if (urlStatus.kind === 'invalid') {
      push('link-url-valid', 'error', urlStatus.reason, link.line);
      continue;
    }
    if (urlStatus.kind === 'relative' && !allowRelativeUrls) {
      push(
        'link-url-absolute',
        'warning',
        `Relative URL "${link.url}" may break when consumed outside your site origin; prefer full https:// URLs (or pass --allow-relative).`,
        link.line
      );
    }

    const dedupeKey = urlStatus.parsed ? urlStatus.parsed.href : link.url.trim();
    if (seenUrls.has(dedupeKey)) {
      push(
        'duplicate-url',
        'warning',
        `Duplicate URL "${link.url}" (first listed on line ${seenUrls.get(dedupeKey)}).`,
        link.line
      );
    } else {
      seenUrls.set(dedupeKey, link.line);
    }

    if (link.url.trim().startsWith('//')) {
      push('prefer-https', 'info', `Prefer explicit https:// instead of scheme-relative URL "${link.url}".`, link.line);
    } else if (urlStatus.parsed && urlStatus.parsed.protocol === 'http:') {
      push('prefer-https', 'info', `Prefer https:// instead of http:// for "${link.url}".`, link.line);
    }

    if (mode === 'index' && link.section && !link.description) {
      push(
        'link-description-recommended',
        'info',
        `Link "${link.title}" has no description; adding ": Brief summary" improves LLM link selection.`,
        link.line
      );
    }
  }

  // 9. Raw HTML tags
  for (const html of doc.htmlLines) {
    push(
      'no-raw-html',
      'warning',
      `Raw HTML tag detected (${html.raw.slice(0, 60)}); keep llms.txt clean Markdown.`,
      html.line
    );
  }

  diagnostics.sort((a, b) => a.line - b.line || severityRank(a.severity) - severityRank(b.severity));
  return diagnostics;
}

function severityRank(severity) {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}
