/**
 * Structural Markdown parser tailored to the llmstxt.org specification.
 */

const ATX_HEADING_RE = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+[ \t]*)?$/;
const FENCE_RE = /^([`~]{3,})/;
const BLOCKQUOTE_RE = /^>[ \t]?(.*)$/;
const LIST_ITEM_RE = /^([ \t]*)([-*+])[ \t]+(.*)$/;
const ORDERED_ITEM_RE = /^([ \t]*)(\d+\.)[ \t]+(.*)$/;
const INLINE_HTML_RE = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?>/;

/**
 * Parse a leading Markdown link `[Title](URL)` while supporting balanced parentheses in URLs.
 *
 * @param {string} text
 * @returns {{ title: string, url: string, rest: string, raw: string } | null}
 */
export function parseLeadingLink(text) {
  if (!text.startsWith('[')) return null;

  let titleEnd = -1;
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === ']') {
      titleEnd = i;
      break;
    }
  }
  if (titleEnd === -1 || text[titleEnd + 1] !== '(') return null;

  let urlEnd = -1;
  let depth = 0;
  let inAngle = false;

  for (let i = titleEnd + 2; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (i === titleEnd + 2 && ch === '<') {
      inAngle = true;
      continue;
    }
    if (inAngle) {
      if (ch === '>') {
        inAngle = false;
        const after = text[i + 1];
        if (after === ')') {
          urlEnd = i + 1;
          break;
        }
      }
      continue;
    }
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      if (depth === 0) {
        urlEnd = i;
        break;
      }
      depth -= 1;
    }
  }

  if (urlEnd === -1) return null;

  const title = text.slice(1, titleEnd).trim();
  let url = text.slice(titleEnd + 2, urlEnd).trim();
  if (url.startsWith('<') && url.endsWith('>')) {
    url = url.slice(1, -1).trim();
  }
  const rest = text.slice(urlEnd + 1);
  return {
    title,
    url,
    rest,
    raw: text.slice(0, urlEnd + 1),
  };
}

/**
 * Parse an llms.txt or llms-full.txt document into a structured representation.
 *
 * @param {string} rawInput
 */
export function parseLlmsTxt(rawInput) {
  const input = typeof rawInput === 'string' ? rawInput : '';
  const hasBom = input.startsWith('\uFEFF');
  const content = hasBom ? input.slice(1) : input;
  const hasCrlf = content.includes('\r\n');
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.length === 0 ? [] : normalized.split('\n');
  const byteSize = Buffer.byteLength(input, 'utf8');

  /** @type {Array<{ level: number, text: string, line: number }>} */
  const headings = [];
  /** @type {Array<{ line: number, lines: string[], text: string, afterFirstHeading: boolean, beforeFirstH2: boolean }>} */
  const blockquotes = [];
  /** @type {Array<{ title: string, normalizedTitle: string, line: number, isOptional: boolean, entries: Array<object>, proseLines: Array<{ line: number, text: string }> }>} */
  const sections = [];
  /** @type {Array<{ line: number, text: string }>} */
  const proseBeforeSections = [];
  /** @type {Array<{ line: number, raw: string }>} */
  const htmlLines = [];
  /** @type {Array<object>} */
  const allLinks = [];
  /** @type {Array<{ line: number, text: string }>} */
  const orderedListItems = [];

  let firstContentLine = null;
  let hasFrontmatter = false;
  let frontmatterEndLine = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLength = 0;
  let currentSection = null;
  let activeBlockquote = null;
  let seenH1 = false;
  let seenH2 = false;

  const flushBlockquote = () => {
    if (activeBlockquote) {
      activeBlockquote.text = activeBlockquote.lines.join(' ').trim();
      blockquotes.push(activeBlockquote);
      activeBlockquote = null;
    }
  };

  let startIndex = 0;
  if (lines[0] === '---') {
    for (let i = 1; i < Math.min(lines.length, 40); i += 1) {
      if (lines[i] === '---') {
        hasFrontmatter = true;
        frontmatterEndLine = i + 1;
        startIndex = i + 1;
        break;
      }
    }
  }

  for (let idx = startIndex; idx < lines.length; idx += 1) {
    const lineNum = idx + 1;
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    const fenceMatch = rawLine.match(FENCE_RE);
    if (fenceMatch) {
      flushBlockquote();
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLength = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLength && trimmed === marker) {
        inFence = false;
        fenceChar = '';
        fenceLength = 0;
      }
      continue;
    }

    if (inFence) continue;

    if (trimmed === '') {
      flushBlockquote();
      continue;
    }

    if (firstContentLine === null) {
      firstContentLine = lineNum;
    }

    if (INLINE_HTML_RE.test(rawLine) && !rawLine.includes('`')) {
      htmlLines.push({ line: lineNum, raw: trimmed });
    }

    const bqMatch = rawLine.match(BLOCKQUOTE_RE);
    if (bqMatch) {
      const text = bqMatch[1].trim();
      if (!activeBlockquote) {
        activeBlockquote = {
          line: lineNum,
          lines: text ? [text] : [],
          text: '',
          afterFirstHeading: seenH1,
          beforeFirstH2: !seenH2,
        };
      } else if (text) {
        activeBlockquote.lines.push(text);
      }
      continue;
    }

    flushBlockquote();

    const headingMatch = rawLine.match(ATX_HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      headings.push({ level, text, line: lineNum });

      if (level === 1 && !seenH1) {
        seenH1 = true;
      } else if (level === 2) {
        seenH2 = true;
        const normalizedTitle = text.toLowerCase();
        currentSection = {
          title: text,
          normalizedTitle,
          line: lineNum,
          isOptional: normalizedTitle === 'optional',
          entries: [],
          proseLines: [],
        };
        sections.push(currentSection);
      }
      continue;
    }

    const orderedMatch = rawLine.match(ORDERED_ITEM_RE);
    if (orderedMatch) {
      const body = orderedMatch[3].trim();
      const link = parseLeadingLink(body);
      let description = '';
      let hasColonSeparator = false;
      orderedListItems.push({ line: lineNum, text: body });
      if (link) {
        const restTrimmed = link.rest.trim();
        if (restTrimmed.startsWith(':')) {
          hasColonSeparator = true;
          description = restTrimmed.slice(1).trim();
        } else {
          description = restTrimmed;
        }
        allLinks.push({
          ...link,
          line: lineNum,
          section: currentSection ? currentSection.title : null,
          description,
          hasColonSeparator,
        });
      }
      if (currentSection) {
        currentSection.entries.push({
          line: lineNum,
          indent: orderedMatch[1].length,
          bullet: orderedMatch[2],
          raw: body,
          ordered: true,
          link,
          description,
          hasColonSeparator,
        });
      }
      continue;
    }

    const listMatch = rawLine.match(LIST_ITEM_RE);
    if (listMatch) {
      const indent = listMatch[1].length;
      const bullet = listMatch[2];
      const body = listMatch[3].trim();
      const link = parseLeadingLink(body);
      let description = '';
      let hasColonSeparator = false;

      if (link) {
        const restTrimmed = link.rest.trim();
        if (restTrimmed.startsWith(':')) {
          hasColonSeparator = true;
          description = restTrimmed.slice(1).trim();
        } else {
          description = restTrimmed;
        }
        allLinks.push({
          ...link,
          line: lineNum,
          section: currentSection ? currentSection.title : null,
          description,
          hasColonSeparator,
        });
      }

      if (currentSection) {
        currentSection.entries.push({
          line: lineNum,
          indent,
          bullet,
          raw: body,
          ordered: false,
          link,
          description,
          hasColonSeparator,
        });
      }
      continue;
    }

    if (currentSection) {
      currentSection.proseLines.push({ line: lineNum, text: trimmed });
    } else {
      proseBeforeSections.push({ line: lineNum, text: trimmed });
    }
  }

  flushBlockquote();

  const h1Headings = headings.filter((h) => h.level === 1);
  const summaryBlockquote =
    blockquotes.find((bq) => bq.afterFirstHeading && bq.beforeFirstH2) ?? null;

  return {
    byteSize,
    lineCount: lines.length,
    hasBom,
    hasCrlf,
    hasFrontmatter,
    frontmatterEndLine,
    firstContentLine,
    headings,
    h1Headings,
    summaryBlockquote,
    blockquotes,
    proseBeforeSections,
    sections,
    links: allLinks,
    orderedListItems,
    htmlLines,
    unclosedFence: inFence,
  };
}
