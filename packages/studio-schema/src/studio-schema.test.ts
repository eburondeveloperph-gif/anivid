import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDiagnosticsForCli,
  parseEpisodeYamlStrict,
  validateTimelineJson,
} from './index';

test('parseEpisodeYamlStrict reports line number and code frame for unknown keys', () => {
  const bad = [
    'title: Strict Test',
    'format: short',
    'fps: 30',
    'unknown_option: true',
    'scenes:',
    '  - template: title',
    '    narration: "Hello world"',
  ].join('\n');

  const res = parseEpisodeYamlStrict(bad);
  assert.equal(res.spec, null);
  assert.ok(res.diagnostics.length >= 1);
  const formatted = formatDiagnosticsForCli(res.diagnostics);
  assert.ok(formatted.includes('episode.yaml:'));
  assert.ok(formatted.includes('^'));
});

test('parseEpisodeYamlStrict rejects SFX referencing missing cue with exact line', () => {
  const bad = [
    'title: Missing Cue Test',
    'format: short',
    'fps: 30',
    'scenes:',
    '  - id: intro',
    '    template: title',
    '    narration: "No markers here."',
    '    sfx:',
    '      - at: "cue:ghost"',
    '        file: pop-02',
  ].join('\n');

  const res = parseEpisodeYamlStrict(bad);
  assert.equal(res.spec, null);
  const err = res.diagnostics.find((d) => d.message.includes('cue:ghost'));
  assert.ok(err);
  assert.equal(err.line, 9);
});

test('parseEpisodeYamlStrict rejects duplicate scene ids', () => {
  const bad = [
    'format: short',
    'fps: 30',
    'scenes:',
    '  - id: dup',
    '    template: title',
    '    narration: "One"',
    '  - id: dup',
    '    template: quote',
    '    narration: "Two"',
  ].join('\n');

  const res = parseEpisodeYamlStrict(bad);
  assert.equal(res.spec, null);
  assert.ok(res.diagnostics.some((d) => d.message.includes('Duplicate scene id')));
});

test('validateTimelineJson enforces monotonic non-overlapping scene timing', () => {
  const invalidTimeline = {
    version: '1.0.0',
    title: 'Overlap Test',
    format: 'short',
    width: 1080,
    height: 1920,
    fps: 30,
    seed: 1,
    duration: 5,
    frameCount: 150,
    scenePadMs: 0,
    voice: { engine: 'kokoro', id: 'af_heart', speed: 1.0 },
    captions: { style: 'karaoke-pop', max_words: 3, position: 'lower-third' },
    scenes: [
      {
        index: 0,
        id: 's1',
        template: 'title',
        props: {},
        start: 0,
        end: 3,
        duration: 3,
        narrationRaw: 'Hi',
        narrationClean: 'Hi',
        narrationWav: 's1.wav',
        contentHash: '12345678',
        cacheHit: false,
        voice: { engine: 'kokoro', id: 'af_heart', speed: 1.0 },
        wordStartIndex: 0,
        wordEndIndex: 0,
        cues: [],
      },
      {
        index: 1,
        id: 's2',
        template: 'quote',
        props: {},
        start: 2,
        end: 5,
        duration: 3,
        narrationRaw: 'Bye',
        narrationClean: 'Bye',
        narrationWav: 's2.wav',
        contentHash: '87654321',
        cacheHit: false,
        voice: { engine: 'kokoro', id: 'af_heart', speed: 1.0 },
        wordStartIndex: 0,
        wordEndIndex: 0,
        cues: [],
      },
    ],
    words: [],
    cues: [],
    sfx: [],
    warnings: [],
    generatedAt: '2026-12-19T00:00:00.000Z',
  };

  const result = validateTimelineJson(invalidTimeline);
  assert.equal(result.timeline, null);
  assert.ok(result.errors.some((e) => e.includes('overlaps')));
});
