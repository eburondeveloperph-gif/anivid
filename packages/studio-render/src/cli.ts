#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { renderEpisodeHeadless } from './renderer';
import type { VideoEncoder } from './ffmpeg';

async function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string', default: 'http://localhost:3000' },
      timeline: { type: 'string' },
      out: { type: 'string', default: 'build/out.mp4' },
      mux: { type: 'string' },
      thumbnail: { type: 'string', default: 'build/thumbnail.png' },
      encoder: { type: 'string', default: 'libx264' },
      crf: { type: 'string', default: '18' },
      preset: { type: 'string', default: 'medium' },
    },
  });

  if (!values.timeline) {
    console.error(
      'Usage: studio-render --timeline build/timeline.json [--url http://localhost:3000] [--out build/out.mp4] [--mux build/mix.m4a] [--thumbnail build/thumbnail.png] [--encoder libx264|h264_videotoolbox] [--crf 18] [--preset medium]'
    );
    process.exit(1);
  }

  const encoder =
    values.encoder === 'h264_videotoolbox'
      ? ('h264_videotoolbox' as VideoEncoder)
      : ('libx264' as VideoEncoder);

  const startedAt = Date.now();
  const result = await renderEpisodeHeadless({
    url: values.url!,
    timelinePath: values.timeline,
    outputPath: values.out!,
    audioMixPath: values.mux,
    thumbnailPath: values.thumbnail,
    encoder,
    crf: Number(values.crf),
    preset: values.preset as
      | 'ultrafast'
      | 'superfast'
      | 'veryfast'
      | 'faster'
      | 'fast'
      | 'medium'
      | 'slow',
    onProgress: (frame, total) => {
      if (frame === 1 || frame === total || frame % 30 === 0) {
        process.stdout.write(`\rRendering frame ${frame}/${total}...`);
      }
    },
  });

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const fpsMeasured = (result.framesRendered / Math.max(0.1, Number(elapsedSec))).toFixed(1);
  console.log(
    `\nDone: ${result.outputPath} (${result.width}x${result.height} @ ${result.fps} fps, ${result.framesRendered} frames in ${elapsedSec}s, ${fpsMeasured} render fps)`
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
