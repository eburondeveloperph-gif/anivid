import { parseDocument, isMap, isPair, isSeq } from 'yaml';
import { EpisodeSpecSchema, type EpisodeSpec } from './episode';
import { TimelineSchema, type TimelineData } from './timeline';

export interface SchemaDiagnostic {
  line: number;
  col: number;
  path: string;
  message: string;
  severity: 'error' | 'warning';
  codeFrame?: string;
}

function buildLineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function offsetToLineCol(
  lineStarts: number[],
  offset: number
): { line: number; col: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  const idx = Math.max(0, lo - 1);
  return { line: idx + 1, col: Math.max(1, offset - lineStarts[idx] + 1) };
}

export function formatCodeFrame(
  source: string,
  line: number,
  col: number
): string {
  const lines = source.split(/\r?\n/);
  const target = lines[line - 1] ?? '';
  const pad = String(line).length;
  const linePrefix = `${String(line).padStart(pad, ' ')} | `;
  const pointerPrefix = `${' '.repeat(pad)} | `;
  const caret = `${' '.repeat(Math.max(0, col - 1))}^`;
  return `${linePrefix}${target}\n${pointerPrefix}${caret}`;
}

function locatePathInYaml(
  doc: ReturnType<typeof parseDocument>,
  path: Array<string | number>,
  source: string
): { line: number; col: number } {
  const lineStarts = buildLineStarts(source);
  let node: unknown = doc.contents;
  let lastRange: [number, number, number] | undefined =
    doc.contents?.range ?? undefined;

  for (const seg of path) {
    if (isMap(node)) {
      const pair = node.items.find(
        (item) =>
          isPair(item) &&
          String((item.key as { value?: unknown })?.value ?? '') === String(seg)
      );
      if (!pair) break;
      const keyRange = (pair.key as { range?: [number, number, number] })?.range;
      const valRange = (pair.value as { range?: [number, number, number] } | null)
        ?.range;
      lastRange = valRange ?? keyRange ?? lastRange;
      node = pair.value;
    } else if (isSeq(node) && typeof seg === 'number') {
      const item = node.items[seg] as
        | { range?: [number, number, number] }
        | undefined;
      if (!item) break;
      lastRange = item.range ?? lastRange;
      node = item;
    } else {
      break;
    }
  }

  return offsetToLineCol(lineStarts, lastRange ? lastRange[0] : 0);
}

export function parseEpisodeYamlStrict(yamlText: string): {
  spec: EpisodeSpec | null;
  diagnostics: SchemaDiagnostic[];
} {
  const diagnostics: SchemaDiagnostic[] = [];
  if (!yamlText.trim()) {
    return {
      spec: null,
      diagnostics: [
        {
          line: 1,
          col: 1,
          path: 'root',
          message: 'episode.yaml is empty.',
          severity: 'error',
          codeFrame: formatCodeFrame(yamlText || ' ', 1, 1),
        },
      ],
    };
  }

  const doc = parseDocument(yamlText, { keepSourceTokens: false });

  for (const err of doc.errors) {
    const pos = err.linePos?.[0] ?? { line: 1, col: 1 };
    diagnostics.push({
      line: pos.line,
      col: pos.col,
      path: 'yaml',
      message: err.message.split('\n')[0],
      severity: 'error',
      codeFrame: formatCodeFrame(yamlText, pos.line, pos.col),
    });
  }
  for (const warn of doc.warnings) {
    const pos = warn.linePos?.[0] ?? { line: 1, col: 1 };
    diagnostics.push({
      line: pos.line,
      col: pos.col,
      path: 'yaml',
      message: warn.message.split('\n')[0],
      severity: 'warning',
    });
  }

  if (diagnostics.some((d) => d.severity === 'error')) {
    return { spec: null, diagnostics };
  }

  const parsed = EpisodeSpecSchema.safeParse(doc.toJS());
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const pathArr = issue.path.filter(
        (seg): seg is string | number =>
          typeof seg === 'string' || typeof seg === 'number'
      );
      const loc = locatePathInYaml(doc, pathArr, yamlText);
      diagnostics.push({
        line: loc.line,
        col: loc.col,
        path: pathArr.join('.') || 'root',
        message: issue.message,
        severity: 'error',
        codeFrame: formatCodeFrame(yamlText, loc.line, loc.col),
      });
    }
    return { spec: null, diagnostics };
  }

  return { spec: parsed.data, diagnostics };
}

export function validateTimelineJson(raw: unknown): {
  timeline: TimelineData | null;
  errors: string[];
} {
  const parsed = TimelineSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      timeline: null,
      errors: parsed.error.issues.map(
        (i) => `${i.path.join('.') || 'root'}: ${i.message}`
      ),
    };
  }
  return { timeline: parsed.data, errors: [] };
}

export function formatDiagnosticsForCli(diagnostics: SchemaDiagnostic[]): string {
  return diagnostics
    .map((d) => {
      const header = `${d.severity.toUpperCase()} episode.yaml:${d.line}:${d.col} (${d.path}) — ${d.message}`;
      return d.codeFrame ? `${header}\n${d.codeFrame}` : header;
    })
    .join('\n\n');
}
