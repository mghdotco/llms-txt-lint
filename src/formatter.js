/**
 * Output formatters: human-readable text, JSON, and GitHub Actions workflow annotations.
 */

function escapeGitHubAnnotation(value) {
  return String(value).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

function escapeGitHubProperty(value) {
  return escapeGitHubAnnotation(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/**
 * Format lint results as plain or ANSI-colored text.
 *
 * @param {Array<Awaited<ReturnType<import('./validator.js').lintLlmsTxt>>>} results
 * @param {{ color?: boolean }} [options]
 * @returns {string}
 */
export function formatText(results, options = {}) {
  const useColor = Boolean(options.color);
  const paint = (code, str) => (useColor ? `\x1b[${code}m${str}\x1b[0m` : str);
  const blocks = [];

  for (const res of results) {
    const lines = [];
    const status = res.valid ? paint('32', 'PASS') : paint('31', 'FAIL');
    lines.push(`${status} ${paint('1', res.source)} (${res.mode}, ${res.stats.sectionCount} sections, ${res.stats.linkCount} links)`);

    for (const d of res.diagnostics) {
      const label =
        d.severity === 'error'
          ? paint('31', 'error  ')
          : d.severity === 'warning'
            ? paint('33', 'warning')
            : paint('36', 'info   ');
      lines.push(`  line ${String(d.line).padEnd(4)} ${label}  ${d.message} ${paint('90', `[${d.rule}]`)}`);
    }

    lines.push(
      `  summary: ${res.stats.errorCount} error(s), ${res.stats.warningCount} warning(s), ${res.stats.infoCount} info`
    );
    blocks.push(lines.join('\n'));
  }

  return blocks.join('\n\n');
}

/**
 * Format lint results as GitHub Actions annotations.
 *
 * @param {Array<Awaited<ReturnType<import('./validator.js').lintLlmsTxt>>>} results
 * @returns {string}
 */
export function formatGitHub(results) {
  const lines = [];
  for (const res of results) {
    const file = escapeGitHubProperty(res.source);
    for (const d of res.diagnostics) {
      const level = d.severity === 'info' ? 'notice' : d.severity;
      const msg = escapeGitHubAnnotation(`[${d.rule}] ${d.message}`);
      lines.push(`::${level} file=${file},line=${d.line}::${msg}`);
    }
  }
  return lines.join('\n');
}

/**
 * Format lint results in the requested output mode.
 *
 * @param {Array<Awaited<ReturnType<import('./validator.js').lintLlmsTxt>>>} results
 * @param {'text' | 'json' | 'github'} format
 * @param {{ color?: boolean }} [options]
 * @returns {string}
 */
export function formatResults(results, format = 'text', options = {}) {
  if (format === 'json') {
    return JSON.stringify(results.length === 1 ? results[0] : { results }, null, 2);
  }
  if (format === 'github') {
    return formatGitHub(results);
  }
  return formatText(results, options);
}
