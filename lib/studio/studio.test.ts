import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEpisodeYaml } from './schema';
import { parseNarrationCues, resolveSfxAnchor } from './cues';
import {
  buildTimeline,
  computeSceneCacheKey,
  createSeededRandom,
  secondsToFrame,
} from './timeline';
import {
  auditCaptionPages,
  buildCaptionPages,
  generateAss,
  generateChapterMarkers,
  generateSrt,
} from './captions';
import { generateFfmpegMixScript, runStudioChecks } from './checks';
import { SAMPLE_EPISODES } from './samples';

test('parseNarrationCues strips cues and pins to following word index', () => {
  const res = parseNarrationCues(
    'Sunlight carries color. [cue:scatter] Blue light scatters most.'
  );
  assert.equal(res.cleanText.includes('[cue:'), false);
  assert.equal(res.cues.length, 1);
  assert.equal(res.cues[0].id, 'scatter');
  assert.equal(res.tokens[res.cues[0].wordIndex], 'Blue');
  // Period before Blue should trigger a sentence pause
  assert.ok(res.tokenPausesBefore[res.cues[0].wordIndex] >= 0.3);
});

test('parseNarrationCues handles duplicate cues and trailing cue gracefully', () => {
  const res = parseNarrationCues('Hello [cue:a] world [cue:a] [cue:end]');
  assert.equal(res.warnings.length, 1);
  assert.equal(res.cues[2].wordIndex, res.tokens.length);
});

test('resolveSfxAnchor supports start, end, cue:, and numeric offsets', () => {
  const cues = [{ id: 'pop', localTime: 1.45 }];
  assert.equal(resolveSfxAnchor('start', 4, cues).localTime, 0);
  assert.equal(resolveSfxAnchor('end', 4, cues).localTime, 3.95);
  assert.equal(resolveSfxAnchor('cue:pop', 4, cues).localTime, 1.45);
  assert.equal(resolveSfxAnchor(2.2, 4, cues).localTime, 2.2);
  const missing = resolveSfxAnchor('cue:missing', 4, cues);
  assert.equal(missing.localTime, 0);
  assert.ok(missing.warning?.includes('missing'));
});

test('parseEpisodeYaml reports accurate line numbers on Zod errors', () => {
  const badYaml = [
    'title: Broken Episode',
    'format: short',
    'fps: 24',
    'scenes:',
    '  - template: title',
    '    narration: "Hello"',
  ].join('\n');
  const { spec, diagnostics } = parseEpisodeYaml(badYaml);
  assert.equal(spec, null);
  assert.ok(diagnostics.length >= 1);
  assert.equal(diagnostics[0].line, 3);
  assert.equal(diagnostics[0].path, 'fps');
});

test('all sample episodes parse cleanly and pass caption paging invariants', () => {
  for (const sample of SAMPLE_EPISODES) {
    const { spec, diagnostics } = parseEpisodeYaml(sample.yaml);
    assert.ok(spec, `Expected sample ${sample.id} to parse: ${JSON.stringify(diagnostics)}`);
    assert.equal(diagnostics.filter((d) => d.severity === 'error').length, 0);

    const timeline = buildTimeline(spec);
    const pages = buildCaptionPages(timeline);
    const audit = auditCaptionPages(timeline, pages);

    assert.equal(audit.valid, true, `Paging audit failed for ${sample.id}: ${JSON.stringify(audit)}`);
    assert.equal(audit.emptyPages, 0);
    assert.equal(audit.crossScenePages, 0);
    assert.equal(audit.missingOrDuplicatedWords, 0);

    // Ensure non-overlapping pages
    for (let i = 0; i < pages.length - 1; i++) {
      assert.ok(
        pages[i].end <= pages[i + 1].start + 1e-4,
        `Page ${i} overlaps page ${i + 1} in ${sample.id}`
      );
    }

    const srt = generateSrt(pages);
    assert.ok(srt.includes('-->'));
    const ass = generateAss(timeline, pages);
    assert.ok(ass.includes('{\\k'));
    assert.ok(ass.includes(`PlayResX: ${timeline.width}`));
    assert.ok(ass.includes(`PlayResY: ${timeline.height}`));
  }
});

test('second timeline build hits TTS content-hash cache', () => {
  const { spec } = parseEpisodeYaml(SAMPLE_EPISODES[0].yaml);
  assert.ok(spec);
  const first = buildTimeline(spec);
  assert.ok(first.scenes.every((s) => s.cacheHit === false));

  const cache = new Set(first.scenes.map((s) => s.contentHash));
  const second = buildTimeline(spec, cache);
  assert.ok(second.scenes.every((s) => s.cacheHit === true));

  // Visual-only prop change must preserve cache key
  const modified = {
    ...spec,
    scenes: spec.scenes.map((s, i) =>
      i === 0 ? { ...s, props: { ...s.props, title: 'Updated Visual Title' } } : s
    ),
  };
  const third = buildTimeline(modified, cache);
  assert.equal(third.scenes[0].cacheHit, true);

  // Narration change must bust only that scene's cache key
  const editedKey = computeSceneCacheKey('Changed narration line', modified.scenes[0].voice ? { ...modified.voice, ...modified.scenes[0].voice } : modified.voice);
  assert.notEqual(editedKey, first.scenes[0].contentHash);
});

test('secondsToFrame and seeded PRNG are deterministic across fps changes', () => {
  assert.equal(secondsToFrame(2.5, 30), 75);
  assert.equal(secondsToFrame(2.5, 60), 150);

  const r1 = createSeededRandom(42);
  const r2 = createSeededRandom(42);
  assert.deepEqual(
    [r1(), r1(), r1(), r1()],
    [r2(), r2(), r2(), r2()]
  );
});

test('license gate fails when an unlicensed SFX asset is referenced', () => {
  const badLicenseYaml = SAMPLE_EPISODES[0].yaml.replace('whoosh-01', 'hit-unlicensed');
  const { spec } = parseEpisodeYaml(badLicenseYaml);
  assert.ok(spec);
  const timeline = buildTimeline(spec);
  const checks = runStudioChecks(timeline);
  const gate = checks.find((c) => c.id === 'license-gate');
  assert.ok(gate);
  assert.equal(gate.status, 'fail');
});

test('FFmpeg mix script includes sidechaincompress, adelay, two-pass loudnorm, and ebur128', () => {
  const { spec } = parseEpisodeYaml(SAMPLE_EPISODES[0].yaml);
  assert.ok(spec);
  const timeline = buildTimeline(spec);
  const script = generateFfmpegMixScript(timeline, 'libx264');
  assert.ok(script.includes('normalize=0'));
  assert.ok(script.includes('sidechaincompress'));
  assert.ok(script.includes('adelay='));
  assert.ok(script.includes('loudnorm=I=-14:TP=-1:LRA=11'));
  assert.ok(script.includes('ebur128=peak=true'));

  const chapters = generateChapterMarkers(timeline);
  assert.ok(chapters.startsWith('00:00 '));
});
