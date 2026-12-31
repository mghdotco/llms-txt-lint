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
 * Format lint results as SARIF v2.1.0 JSON for GitHub Code Scanning.
 *
 * @param {Array<Awaited<ReturnType<import('./validator.js').lintLlmsTxt>>>} results
 * @returns {string}
 */
export function formatSarif(results) {
  const ruleIds = new Set();
  const sarifResults = [];

  for (const res of results) {
    for (const d of res.diagnostics) {
      ruleIds.add(d.rule);
      const level = d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'note';
      sarifResults.push({
        ruleId: d.rule,
        level,
        message: { text: d.message },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: res.source },
              region: { startLine: d.line },
            },
          },
        ],
      });
    }
  }

  const payload = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'llms-txt-lint',
            informationUri: 'https://github.com/mghdotco/llms-txt-lint',
            rules: [...ruleIds].sort().map((id) => ({
              id,
              shortDescription: { text: id },
            })),
          },
        },
        results: sarifResults,
      },
    ],
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Format lint results in the requested output mode.
 *
 * @param {Array<Awaited<ReturnType<import('./validator.js').lintLlmsTxt>>>} results
 * @param {'text' | 'json' | 'github' | 'sarif'} format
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
  if (format === 'sarif') {
    return formatSarif(results);
  }
  return formatText(results, options);
}
