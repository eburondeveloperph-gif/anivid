import {
  FORMAT_PRESETS,
  type CaptionStyle,
  type TimelineData,
  type TimelineWord,
} from './schema';

export interface CaptionPage {
  index: number;
  scene: number;
  sceneId: string;
  words: TimelineWord[];
  text: string;
  lines: string[];
  start: number;
  end: number;
  firstWordStart: number;
  lastWordEnd: number;
}

export interface PagingAuditResult {
  valid: boolean;
  pageCount: number;
  emptyPages: number;
  crossScenePages: number;
  totalInputWords: number;
  totalPagedWords: number;
  missingOrDuplicatedWords: number;
}

const LEAD_IN_S = 0.08;
const TAIL_OUT_S = 0.15;
const PAUSE_BREAK_S = 0.3;

function splitIntoLines(words: TimelineWord[], maxCharsPerLine: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w.text}` : w.text;
    if (current && candidate.length > maxCharsPerLine && lines.length < 1) {
      lines.push(current);
      current = w.text;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Single source of truth for caption paging across burned-in Canvas captions, .srt, and .ass.
 * Guarantees:
 *  - No empty page
 *  - No page crossing a scene boundary
 *  - Breaks on sentence punctuation and pauses > 300ms
 *  - Every word appears exactly once
 */
export function buildCaptionPages(timeline: TimelineData): CaptionPage[] {
  const preset = FORMAT_PRESETS[timeline.format];
  const style: CaptionStyle = timeline.captions.style;
  const maxWords =
    style === 'classic'
      ? Math.max(timeline.captions.max_words, 6)
      : timeline.captions.max_words;
  const maxChars = preset.maxCharsPerLine;

  const pages: CaptionPage[] = [];

  for (const scene of timeline.scenes) {
    const sceneWords = timeline.words.slice(scene.wordStartIndex, scene.wordEndIndex);
    if (sceneWords.length === 0) continue;

    let chunk: TimelineWord[] = [];

    const flush = () => {
      if (chunk.length === 0) return;
      const first = chunk[0];
      const last = chunk[chunk.length - 1];
      const rawStart = Math.max(scene.start, first.start - LEAD_IN_S);
      const rawEnd = Math.min(scene.end + 0.08, last.end + TAIL_OUT_S);

      pages.push({
        index: pages.length,
        scene: scene.index,
        sceneId: scene.id,
        words: chunk,
        text: chunk.map((w) => w.text).join(' '),
        lines:
          style === 'classic'
            ? splitIntoLines(chunk, maxChars)
            : [chunk.map((w) => w.text).join(' ')],
        start: Number(rawStart.toFixed(4)),
        end: Number(Math.max(rawStart + 0.1, rawEnd).toFixed(4)),
        firstWordStart: first.start,
        lastWordEnd: last.end,
      });
      chunk = [];
    };

    for (let i = 0; i < sceneWords.length; i++) {
      const word = sceneWords[i];
      if (chunk.length > 0) {
        const prev = chunk[chunk.length - 1];
        const gap = word.start - prev.end;
        const charLen =
          chunk.reduce((acc, w) => acc + w.text.length + 1, 0) + word.text.length;

        const pauseBreak = gap > PAUSE_BREAK_S;
        const wordLimit = chunk.length >= maxWords;
        const classicCharLimit = style === 'classic' && charLen > maxChars * 2;
        const sentenceBreak = /[.!?]["')\]]*$/.test(prev.text);

        if (sentenceBreak || pauseBreak || wordLimit || classicCharLimit) {
          flush();
        }
      }
      chunk.push(word);
    }
    flush();
  }

  // Clamp end of page to next page start so pages never overlap on screen
  for (let i = 0; i < pages.length - 1; i++) {
    if (pages[i].end > pages[i + 1].start) {
      pages[i].end = Number(Math.max(pages[i].start + 0.05, pages[i + 1].start).toFixed(4));
    }
  }

  return pages;
}

export function auditCaptionPages(
  timeline: TimelineData,
  pages: CaptionPage[]
): PagingAuditResult {
  let emptyPages = 0;
  let crossScenePages = 0;
  const seenWordIndices = new Map<number, number>();

  for (const page of pages) {
    if (page.words.length === 0) emptyPages++;
    const scenes = new Set(page.words.map((w) => w.scene));
    if (scenes.size > 1) crossScenePages++;
    for (const w of page.words) {
      seenWordIndices.set(w.index, (seenWordIndices.get(w.index) ?? 0) + 1);
    }
  }

  let missingOrDuplicated = 0;
  for (const w of timeline.words) {
    const count = seenWordIndices.get(w.index) ?? 0;
    if (count !== 1) missingOrDuplicated++;
  }

  const totalPagedWords = pages.reduce((acc, p) => acc + p.words.length, 0);
  return {
    valid:
      emptyPages === 0 &&
      crossScenePages === 0 &&
      missingOrDuplicated === 0 &&
      totalPagedWords === timeline.words.length,
    pageCount: pages.length,
    emptyPages,
    crossScenePages,
    totalInputWords: timeline.words.length,
    totalPagedWords,
    missingOrDuplicatedWords: missingOrDuplicated,
  };
}

function formatSrtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rem = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(
    s
  ).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
}

export function generateSrt(pages: CaptionPage[]): string {
  return pages
    .map(
      (page, i) =>
        `${i + 1}\n${formatSrtTime(page.start)} --> ${formatSrtTime(page.end)}\n${page.lines.join(
          '\n'
        )}`
    )
    .join('\n\n')
    .concat(pages.length ? '\n' : '');
}

function formatAssTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const rem = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(
    rem
  ).padStart(2, '0')}`;
}

export function generateAss(timeline: TimelineData, pages: CaptionPage[]): string {
  const preset = FORMAT_PRESETS[timeline.format];
  const fontSize = timeline.format === 'long' ? 54 : 74;
  const marginV = Math.round(
    preset.height *
      (timeline.captions.position === 'center'
        ? 0.42
        : timeline.captions.position === 'bottom'
          ? preset.safeZone.bottom * 0.55
          : preset.safeZone.bottom)
  );
  const primaryColour = '&H000BB0F5'; // Amber highlight (BGR in ASS)
  const secondaryColour = '&H00FFFFFF'; // White unspoken
  const outlineColour = '&H000D0F14';

  const header = [
    '[Script Info]',
    `Title: ${timeline.title}`,
    'ScriptType: v4.00+',
    `PlayResX: ${preset.width}`,
    `PlayResY: ${preset.height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Karaoke,Plus Jakarta Sans,${fontSize},${primaryColour},${secondaryColour},${outlineColour},&H80000000,-1,0,0,0,100,100,0,0,${
      timeline.captions.style === 'boxed' ? 3 : 1
    },5,2,2,80,80,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = pages.map((page) => {
    const lineBreaksAfter = new Set<number>();
    if (page.lines.length > 1) {
      const firstLineWordCount = page.lines[0].split(/\s+/).length;
      lineBreaksAfter.add(firstLineWordCount - 1);
    }

    const parts: string[] = [];
    for (let i = 0; i < page.words.length; i++) {
      const w = page.words[i];
      const nextStart =
        i < page.words.length - 1 ? page.words[i + 1].start : w.end;
      const durCs = Math.max(1, Math.round((nextStart - w.start) * 100));
      const safeText = w.text.replace(/\{|\}/g, '');
      const sep = lineBreaksAfter.has(i) ? '\\N' : i < page.words.length - 1 ? ' ' : '';
      parts.push(`{\\k${durCs}}${safeText}${sep}`);
    }

    return `Dialogue: 0,${formatAssTime(page.start)},${formatAssTime(
      page.end
    )},Karaoke,,0,0,0,,${parts.join('')}`;
  });

  return [...header, ...events, ''].join('\n');
}

export function getActivePageAtTime(
  pages: CaptionPage[],
  time: number
): CaptionPage | null {
  for (const page of pages) {
    if (time >= page.start && time <= page.end) return page;
  }
  return null;
}

export function generateChapterMarkers(timeline: TimelineData): string {
  return timeline.scenes
    .map((scene) => {
      const totalSecs = Math.floor(scene.start);
      const mins = Math.floor(totalSecs / 60);
      const secs = totalSecs % 60;
      const label =
        typeof scene.props.title === 'string'
          ? scene.props.title
          : scene.template === 'lower-third' && typeof scene.props.name === 'string'
            ? scene.props.name
            : scene.id;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} ${label}`;
    })
    .join('\n');
}
