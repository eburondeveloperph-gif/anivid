import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import {
  buildMuxArgs,
  runFfmpegCommand,
  startFfmpegRgbaEncoder,
  type VideoEncoder,
} from './ffmpeg';

export interface RenderEpisodeOptions {
  /** Base URL of the Motion Canvas / studio-template server exposing window.__studio */
  url: string;
  /** Path to timeline.json (single source of timing) */
  timelinePath: string;
  /** Final silent video MP4 path (or muxed MP4 if audioMixPath is provided) */
  outputPath: string;
  /** Optional normalized mix.m4a to mux via -c copy */
  audioMixPath?: string;
  /** Optional PNG thumbnail output path */
  thumbnailPath?: string;
  /** Video encoder (default libx264 CRF 18 preset medium) */
  encoder?: VideoEncoder;
  crf?: number;
  preset?: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow';
  onProgress?: (frame: number, totalFrames: number) => void;
}

interface StudioPageHook {
  setTimeline(timeline: unknown): Promise<void>;
  getMetadata(): { width: number; height: number; fps: number; frameCount: number; duration: number };
  renderFrameRgba(frameIndex: number): number[];
  captureThumbnailDataUrl(timeSec: number): string;
}

/**
 * Drives headless Chromium via Playwright, waits for document.fonts.ready and assets,
 * steps frame-by-frame through window.__studio.renderFrameRgba(frame), and pipes raw
 * RGBA buffers directly into FFmpeg stdin.
 */
export async function renderEpisodeHeadless(
  opts: RenderEpisodeOptions
): Promise<{
  framesRendered: number;
  width: number;
  height: number;
  fps: number;
  outputPath: string;
}> {
  const timelineRaw = await readFile(opts.timelinePath, 'utf8');
  const timeline = JSON.parse(timelineRaw) as {
    width: number;
    height: number;
    fps: number;
    frameCount: number;
    duration: number;
  };

  await mkdir(path.dirname(path.resolve(opts.outputPath)), { recursive: true });

  const silentPath = opts.audioMixPath
    ? opts.outputPath.replace(/\.mp4$/i, '.silent.mp4')
    : opts.outputPath;

  // Dynamic import keeps Playwright out of Next.js client/server bundles.
  const playwrightPkg = 'playwright';
  const pw = (await import(/* webpackIgnore: true */ playwrightPkg)) as {
    chromium: {
      launch(options: { headless: boolean; args: string[] }): Promise<{
        newPage(options: {
          viewport: { width: number; height: number };
          deviceScaleFactor: number;
        }): Promise<{
          goto(url: string, options: { waitUntil: 'networkidle' }): Promise<void>;
          waitForFunction(fn: () => boolean, arg?: unknown, options?: { timeout?: number }): Promise<void>;
          evaluate<R, A = undefined>(fn: (arg: A) => R | Promise<R>, arg?: A): Promise<R>;
        }>;
        close(): Promise<void>;
      }>;
    };
  };

  const browser = await pw.chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
    ],
  });

  const encoder = startFfmpegRgbaEncoder({
    width: timeline.width,
    height: timeline.height,
    fps: timeline.fps,
    durationSec: timeline.duration,
    outputPath: silentPath,
    encoder: opts.encoder ?? 'libx264',
    crf: opts.crf ?? 18,
    preset: opts.preset ?? 'medium',
  });

  try {
    const page = await browser.newPage({
      viewport: { width: timeline.width, height: timeline.height },
      deviceScaleFactor: 1,
    });

    await page.goto(opts.url, { waitUntil: 'networkidle' });

    // Wait for fonts, images, and the window.__studio render hook before frame 0
    await page.waitForFunction(
      () =>
        Boolean(
          (window as unknown as { __studio?: StudioPageHook }).__studio
        ),
      undefined,
      { timeout: 30000 }
    );

    await page.evaluate(async (tl) => {
      const studio = (window as unknown as { __studio: StudioPageHook }).__studio;
      await document.fonts.ready;
      const imgs = Array.from(document.images);
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((res) => {
                img.addEventListener('load', res, { once: true });
                img.addEventListener('error', res, { once: true });
              })
        )
      );
      await studio.setTimeline(tl);
    }, timeline);

    const totalFrames = Math.max(1, timeline.frameCount);

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      // Base64-encode raw RGBA inside Chromium to avoid massive JSON number arrays over CDP
      const b64 = await page.evaluate((idx) => {
        const studio = (window as unknown as { __studio: StudioPageHook }).__studio;
        const rgba = studio.renderFrameRgba(idx);
        const bytes = rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray
          ? rgba
          : new Uint8Array(rgba);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        return btoa(binary);
      }, frameIdx);

      const frameBuffer = Buffer.from(b64, 'base64');
      await encoder.writeFrame(frameBuffer);

      if (opts.onProgress) {
        opts.onProgress(frameIdx + 1, totalFrames);
      }
    }

    if (opts.thumbnailPath) {
      const thumbDataUrl = await page.evaluate((t) => {
        const studio = (window as unknown as { __studio: StudioPageHook }).__studio;
        return studio.captureThumbnailDataUrl(t);
      }, Math.min(0.65, timeline.duration * 0.1));
      const base64Png = thumbDataUrl.replace(/^data:image\/png;base64,/, '');
      await writeFile(opts.thumbnailPath, Buffer.from(base64Png, 'base64'));
    }

    await encoder.finish();

    if (opts.audioMixPath) {
      await runFfmpegCommand(
        buildMuxArgs(silentPath, opts.audioMixPath, opts.outputPath)
      );
    }

    return {
      framesRendered: totalFrames,
      width: timeline.width,
      height: timeline.height,
      fps: timeline.fps,
      outputPath: opts.outputPath,
    };
  } finally {
    await browser.close();
  }
}
