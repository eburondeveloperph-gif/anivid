export interface ParsedCueMarker {
  id: string;
  /** Index into the clean token list that this cue attaches to (start time of next word, or end of narration if trailing). */
  wordIndex: number;
}

export interface ParsedNarration {
  raw: string;
  cleanText: string;
  tokens: string[];
  /** Line index (0-based) for each token, preserving author line breaks. */
  tokenLines: number[];
  /** Pause hints (seconds) occurring immediately before token i based on punctuation/newlines. */
  tokenPausesBefore: number[];
  cues: ParsedCueMarker[];
  warnings: string[];
}

const CUE_REGEX = /\[cue:([a-zA-Z0-9_-]+)\]/g;

/**
 * Strips [cue:name] markers before TTS while pinning each cue to the word immediately following it.
 */
export function parseNarrationCues(raw: string): ParsedNarration {
  const tokens: string[] = [];
  const tokenLines: number[] = [];
  const tokenPausesBefore: number[] = [];
  const cues: ParsedCueMarker[] = [];
  const warnings: string[] = [];
  const seenCues = new Set<string>();

  const lines = raw.split(/\r?\n/);

  let pendingPause = 0;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    let lastIndex = 0;
    CUE_REGEX.lastIndex = 0;

    const pushWords = (chunk: string) => {
      const parts = chunk
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0);
      for (const word of parts) {
        tokens.push(word);
        tokenLines.push(lineIdx);
        tokenPausesBefore.push(pendingPause);

        if (/[.!?]["')\]]*$/.test(word)) {
          pendingPause = 0.36;
        } else if (/[,;:]["')\]]*$/.test(word)) {
          pendingPause = 0.16;
        } else if (word === '—' || word === '--') {
          pendingPause = 0.22;
        } else {
          pendingPause = 0;
        }
      }
    };

    let match: RegExpExecArray | null;
    while ((match = CUE_REGEX.exec(line)) !== null) {
      const before = line.slice(lastIndex, match.index);
      if (before.trim()) {
        pushWords(before);
      }
      const cueId = match[1];
      if (seenCues.has(cueId)) {
        warnings.push(`Duplicate cue "${cueId}" in scene narration.`);
      }
      seenCues.add(cueId);
      cues.push({
        id: cueId,
        wordIndex: tokens.length,
      });
      lastIndex = match.index + match[0].length;
    }

    const tail = line.slice(lastIndex);
    if (tail.trim()) {
      pushWords(tail);
    }

    if (lineIdx < lines.length - 1 && pendingPause < 0.28) {
      pendingPause = 0.32;
    }
  }

  // First word never starts with a leading pause inside the scene.
  if (tokenPausesBefore.length > 0) {
    tokenPausesBefore[0] = 0;
  }

  const cleanText = tokens.join(' ');
  return {
    raw,
    cleanText,
    tokens,
    tokenLines,
    tokenPausesBefore,
    cues,
    warnings,
  };
}

/**
 * Resolve an SFX anchor ("start", "end", "cue:name", or float seconds offset) to scene-local seconds.
 */
export function resolveSfxAnchor(
  anchor: string | number,
  sceneDuration: number,
  cues: Array<{ id: string; localTime: number }>
): { localTime: number; warning?: string } {
  if (typeof anchor === 'number') {
    const clamped = Math.max(0, Math.min(sceneDuration, anchor));
    return {
      localTime: clamped,
      warning:
        anchor > sceneDuration
          ? `SFX offset ${anchor.toFixed(2)}s exceeds scene duration ${sceneDuration.toFixed(2)}s.`
          : undefined,
    };
  }

  const trimmed = anchor.trim();
  if (trimmed === 'start') {
    return { localTime: 0 };
  }
  if (trimmed === 'end') {
    return { localTime: Math.max(0, sceneDuration - 0.05) };
  }
  if (trimmed.startsWith('cue:')) {
    const target = trimmed.slice(4);
    const cue = cues.find((c) => c.id === target);
    if (cue) {
      return { localTime: cue.localTime };
    }
    return {
      localTime: 0,
      warning: `SFX references missing cue "${target}"; placed at scene start.`,
    };
  }

  const asNumber = Number(trimmed);
  if (Number.isFinite(asNumber) && asNumber >= 0) {
    return { localTime: Math.min(sceneDuration, asNumber) };
  }

  return {
    localTime: 0,
    warning: `Unrecognized SFX anchor "${anchor}"; placed at scene start.`,
  };
}
