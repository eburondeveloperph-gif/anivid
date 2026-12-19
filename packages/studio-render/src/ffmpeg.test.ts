import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMuxArgs,
  buildRawRgbaFfmpegArgs,
  parseFrameMd5Digest,
} from './ffmpeg';

test('buildRawRgbaFfmpegArgs emits explicit libx264 CRF 18 yuv420p faststart flags', () => {
  const args = buildRawRgbaFfmpegArgs({
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 12.5,
    outputPath: 'build/video.silent.mp4',
    encoder: 'libx264',
    crf: 18,
    preset: 'medium',
  });

  assert.ok(args.includes('rawvideo'));
  assert.ok(args.includes('rgba'));
  assert.ok(args.includes('1080x1920'));
  assert.ok(args.includes('pipe:0'));
  assert.ok(args.includes('-an'));
  assert.ok(args.includes('libx264'));
  assert.ok(args.includes('-crf'));
  assert.ok(args.includes('18'));
  assert.ok(args.includes('-preset'));
  assert.ok(args.includes('medium'));
  assert.ok(args.includes('yuv420p'));
  assert.ok(args.includes('+faststart'));
});

test('buildRawRgbaFfmpegArgs supports h264_videotoolbox draft encoder', () => {
  const args = buildRawRgbaFfmpegArgs({
    width: 1920,
    height: 1080,
    fps: 60,
    outputPath: 'build/draft.mp4',
    encoder: 'h264_videotoolbox',
    bitrate: '12M',
  });

  assert.ok(args.includes('h264_videotoolbox'));
  assert.ok(args.includes('12M'));
  assert.ok(args.includes('1920x1080'));
});

test('buildMuxArgs copies streams without re-encoding', () => {
  const args = buildMuxArgs('build/silent.mp4', 'build/mix.m4a', 'build/out.mp4');
  assert.deepEqual(args, [
    '-y',
    '-i',
    'build/silent.mp4',
    '-i',
    'build/mix.m4a',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    '-shortest',
    'build/out.mp4',
  ]);
});

test('parseFrameMd5Digest extracts frame checksums ignoring comment lines', () => {
  const sample = [
    '#tb 0: 1/30',
    '0, 0, 0, 1, 2073600, abc123def',
    '0, 1, 1, 1, 2073600, 999888777',
  ].join('\n');
  assert.deepEqual(parseFrameMd5Digest(sample), ['abc123def', '999888777']);
});
