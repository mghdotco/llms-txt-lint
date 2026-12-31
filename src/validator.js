import { parseLlmsTxt } from './parser.js';
import { classifyUrl, runStaticRules } from './rules.js';

/**
 * Determine whether a filename corresponds to llms-full.txt.
 *
 * @param {string | undefined} filePath
 * @returns {'index' | 'full'}
 */
export function detectMode(filePath) {
  if (!filePath) return 'index';
  return /llms-full\.txt$/i.test(filePath) ? 'full' : 'index';
}

/**
 * Check reachability of unique http(s) URLs with concurrency limits and HEAD->GET fallback.
 *
 * @param {Array<{ url: string, line: number }>} links
 * @param {{ timeoutMs?: number, concurrency?: number, fetchImpl?: typeof fetch }} options
 * @returns {Promise<Array<import('./rules.js').Diagnostic>>}
 */
export async function checkLinks(links, options = {}) {
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 8000;
  const concurrency = typeof options.concurrency === 'number' && options.concurrency > 0 ? options.concurrency : 4;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  if (typeof fetchFn !== 'function') {
    throw new Error('Global fetch is not available in this Node.js runtime.');
  }

  /** @type {Array<{ url: string, line: number }>} */
  const targets = [];
  const seen = new Set();
  for (const link of links) {
    const info = classifyUrl(link.url);
    if (info.kind !== 'absolute' || !info.parsed) continue;
    if (seen.has(info.parsed.href)) continue;
    seen.add(info.parsed.href);
    targets.push({ url: info.parsed.href, line: link.line });
  }

  /** @type {Array<import('./rules.js').Diagnostic>} */
  const diagnostics = [];
  let cursor = 0;

  async function probe(target) {
    const attempt = async (method) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetchFn(target.url, {
          method,
          redirect: 'follow',
          signal: controller.signal,
          headers: { 'User-Agent': 'llms-txt-lint/1.0 (+https://mghdotco.ir)' },
        });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let res = await attempt('HEAD');
      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await attempt('GET');
      }
      if (!res.ok) {
        diagnostics.push({
          rule: 'link-reachable',
          severity: res.status >= 400 && res.status < 500 ? 'error' : 'warning',
          message: `URL returned HTTP ${res.status}: ${target.url}`,
          line: target.line,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      diagnostics.push({
        rule: 'link-reachable',
        severity: 'error',
        message: `Failed to reach URL (${msg}): ${target.url}`,
        line: target.line,
      });
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
    while (cursor < targets.length) {
      const current = targets[cursor];
      cursor += 1;
      await probe(current);
    }
  });

  await Promise.all(workers);
  return diagnostics;
}

/**
 * Lint an llms.txt or llms-full.txt string and return structured diagnostics and summary stats.
 *
 * @param {string} content
 * @param {{
 *   source?: string,
 *   mode?: 'index' | 'full',
 *   maxBytes?: number,
 *   allowRelativeUrls?: boolean,
 *   strict?: boolean,
 *   checkLinks?: boolean,
 *   timeoutMs?: number,
 *   concurrency?: number,
 *   fetchImpl?: typeof fetch
 * }} [options]
 */
export async function lintLlmsTxt(content, options = {}) {
  const mode = options.mode ?? detectMode(options.source);
  const strict = Boolean(options.strict);
  const doc = parseLlmsTxt(content);
  const diagnostics = runStaticRules(doc, {
    mode,
    maxBytes: options.maxBytes,
    allowRelativeUrls: options.allowRelativeUrls,
  });

  if (options.checkLinks) {
    const linkDiagnostics = await checkLinks(doc.links, {
      timeoutMs: options.timeoutMs,
      concurrency: options.concurrency,
      fetchImpl: options.fetchImpl,
    });
    diagnostics.push(...linkDiagnostics);
    diagnostics.sort((a, b) => a.line - b.line);
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const infoCount = diagnostics.filter((d) => d.severity === 'info').length;
  const valid = errorCount === 0 && (!strict || warningCount === 0);

  return {
    source: options.source ?? '<input>',
    mode,
    valid,
    stats: {
      byteSize: doc.byteSize,
      estimatedTokens: Math.ceil(doc.byteSize / 4),
      lineCount: doc.lineCount,
      sectionCount: doc.sections.length,
      linkCount: doc.links.length,
      hasOptionalSection: doc.sections.some((s) => s.isOptional),
      errorCount,
      warningCount,
      infoCount,
    },
    diagnostics,
  };
}
