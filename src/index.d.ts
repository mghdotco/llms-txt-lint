export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  rule: string;
  severity: Severity;
  message: string;
  line: number;
}

export interface ParsedLink {
  title: string;
  url: string;
  rest: string;
  raw: string;
  line: number;
  section: string | null;
  description: string;
  hasColonSeparator: boolean;
}

export interface LintStats {
  byteSize: number;
  estimatedTokens: number;
  lineCount: number;
  sectionCount: number;
  linkCount: number;
  hasOptionalSection: boolean;
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export interface LintResult {
  source: string;
  mode: 'index' | 'full';
  valid: boolean;
  stats: LintStats;
  diagnostics: Diagnostic[];
}

export interface LintOptions {
  source?: string;
  mode?: 'index' | 'full';
  maxBytes?: number;
  allowRelativeUrls?: boolean;
  strict?: boolean;
  checkLinks?: boolean;
  timeoutMs?: number;
  concurrency?: number;
  fetchImpl?: typeof fetch;
}

export function parseLeadingLink(
  text: string
): { title: string; url: string; rest: string; raw: string } | null;

export function parseLlmsTxt(rawInput: string): {
  byteSize: number;
  lineCount: number;
  hasBom: boolean;
  hasCrlf: boolean;
  hasFrontmatter: boolean;
  frontmatterEndLine: number;
  firstContentLine: number | null;
  headings: Array<{ level: number; text: string; line: number }>;
  h1Headings: Array<{ level: number; text: string; line: number }>;
  summaryBlockquote: { line: number; lines: string[]; text: string; afterFirstHeading: boolean; beforeFirstH2: boolean } | null;
  blockquotes: Array<{ line: number; lines: string[]; text: string; afterFirstHeading: boolean; beforeFirstH2: boolean }>;
  proseBeforeSections: Array<{ line: number; text: string }>;
  sections: Array<{
    title: string;
    normalizedTitle: string;
    line: number;
    isOptional: boolean;
    entries: Array<Record<string, unknown>>;
    proseLines: Array<{ line: number; text: string }>;
  }>;
  links: ParsedLink[];
  orderedListItems: Array<{ line: number; text: string }>;
  htmlLines: Array<{ line: number; raw: string }>;
  unclosedFence: boolean;
};

export function classifyUrl(
  rawUrl: string
): { kind: 'absolute' | 'relative' | 'unsafe' | 'empty' | 'invalid'; parsed?: URL; reason?: string };

export function runStaticRules(
  doc: ReturnType<typeof parseLlmsTxt>,
  options?: { mode?: 'index' | 'full'; maxBytes?: number; allowRelativeUrls?: boolean }
): Diagnostic[];

export function checkLinks(
  links: Array<{ url: string; line: number }>,
  options?: { timeoutMs?: number; concurrency?: number; fetchImpl?: typeof fetch }
): Promise<Diagnostic[]>;

export function detectMode(filePath?: string): 'index' | 'full';

export function lintLlmsTxt(content: string, options?: LintOptions): Promise<LintResult>;

export function formatText(results: LintResult[], options?: { color?: boolean }): string;
export function formatGitHub(results: LintResult[]): string;
export function formatSarif(results: LintResult[]): string;
export function formatResults(
  results: LintResult[],
  format?: 'text' | 'json' | 'github' | 'sarif',
  options?: { color?: boolean }
): string;
