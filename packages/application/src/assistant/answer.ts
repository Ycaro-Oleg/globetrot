/**
 * Reads Pip's answer: `{"summary": string, "changes": [...]}`. A model that reasons before answering can run out of
 * output tokens mid-answer, leaving JSON cut off in the middle of a change. Rather than losing the whole answer,
 * the summary and every change that arrived complete are kept; the change cut off is dropped.
 */
export interface PipAnswer {
  readonly summary: string;
  readonly changes: readonly unknown[];
  /** False when the JSON was cut off or broken and only what arrived whole was kept. */
  readonly complete: boolean;
}

export function readPipAnswer(content: string): PipAnswer {
  try {
    const parsed = JSON.parse(content) as { summary?: unknown; changes?: unknown };
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      changes: Array.isArray(parsed.changes) ? parsed.changes : [],
      complete: true,
    };
  } catch {
    return { summary: salvageSummary(content), changes: salvageChanges(content), complete: false };
  }
}

/** The `summary` string, when it arrived whole. */
function salvageSummary(content: string): string {
  const match = /"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(content);
  if (!match) return '';
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return '';
  }
}

/** Every object in the `changes` array that closed before the text ended. */
function salvageChanges(content: string): unknown[] {
  const start = /"changes"\s*:\s*\[/.exec(content);
  if (!start) return [];
  const out: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let objectStart = -1;
  for (let i = start.index + start[0].length; i < content.length; i += 1) {
    const char = content[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') {
      if (depth === 0) objectStart = i;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && objectStart >= 0) {
        try {
          out.push(JSON.parse(content.slice(objectStart, i + 1)));
        } catch {
          /* a broken object: skip it */
        }
        objectStart = -1;
      }
    } else if (char === ']' && depth === 0) break;
  }
  return out;
}
