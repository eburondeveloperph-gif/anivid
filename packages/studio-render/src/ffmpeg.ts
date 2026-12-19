import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

export type VideoEncoder = 'libx264' | 'h264_videotoolbox';

export interface FfmpegEncodeOptions {
  width: number;
  height: number;
  fps: number;
  durationSec?: number;
  outputPath: string;
  encoder?: VideoEncoder;
  crf?: number;
  preset?: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow';
  bitrate?: string;
  pixelFormat?: 'yuv420p';
}

export function buildRawRgbaFfmpegArgs(opts: FfmpegEncodeOptions): string[] {
  const encoder = opts.encoder ?? 'libx264';
  const crf = opts.crf ?? 18;
  const preset = opts.preset ?? 'medium';
  const pixFmt = opts.pixelFormat ?? 'yuv420p';

  const args: string[] = [
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${opts.width}x${opts.height}`,
    '-r',
    String(opts.fps),
    '-i',
    'pipe:0',
    '-an', // silent video pass; normalized audio is muxed separately with -c copy
  ];

  if (encoder === 'libx264') {
    args.push(
      '-c:v',
      'libx264',
      '-crf',
      String(crf),
      '-preset',
      preset,
      '-pix_fmt',
      pixFmt,
      '-profile:v',
      'high',
      '-movflags',
      '+faststart'
    );
  } else {
    args.push(
      '-c:v',
      'h264_videotoolbox',
      '-b:v',
      opts.bitrate ?? '10M',
      '-pix_fmt',
      pixFmt,
      '-movflags',
      '+faststart'
    );
  }

  if (typeof opts.durationSec === 'number' && opts.durationSec > 0) {
    args.push('-t', opts.durationSec.toFixed(4));
  }

  args.push(opts.outputPath);
  return args;
}

export function buildMuxArgs(
  silentVideoPath: string,
  audioMixPath: string,
  finalMp4Path: string
): string[] {
  return [
    '-y',
    '-i',
    silentVideoPath,
    '-i',
    audioMixPath,
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    '-shortest',
    finalMp4Path,
  ];
}

export interface RawRgbaWriter {
  process: ChildProcessWithoutNullStreams;
  writeFrame(rgba: Buffer | Uint8Array): Promise<void>;
  finish(): Promise<{ stderr: string }>;
}

/**
 * Spawns FFmpeg configured to read raw RGBA frames from stdin with backpressure handling.
 */
export function startFfmpegRgbaEncoder(opts: FfmpegEncodeOptions): RawRgbaWriter {
  const expectedBytes = opts.width * opts.height * 4;
  const args = buildRawRgbaFfmpegArgs(opts);
  const proc = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'] });

  let stderr = '';
  proc.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  const writeFrame = async (rgba: Buffer | Uint8Array): Promise<void> => {
    if (rgba.byteLength !== expectedBytes) {
      throw new Error(
        `RGBA frame size mismatch: expected ${expectedBytes} bytes (${opts.width}x${opts.height}x4), received ${rgba.byteLength}.`
      );
    }
    const ok = proc.stdin.write(rgba);
    if (!ok) {
      await new Promise<void>((resolve, reject) => {
        const onDrain = () => {
          proc.stdin.off('error', onError);
          resolve();
        };
        const onError = (err: Error) => {
          proc.stdin.off('drain', onDrain);
          reject(err);
        };
        proc.stdin.once('drain', onDrain);
        proc.stdin.once('error', onError);
      });
    }
  };

  const finish = async (): Promise<{ stderr: string }> => {
    proc.stdin.end();
    await new Promise<void>((resolve, reject) => {
      proc.once('error', reject);
      proc.once('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}\n${stderr}`));
      });
    });
    return { stderr };
  };

  return { process: proc, writeFrame, finish };
}

export async function runFfmpegCommand(args: string[]): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    proc.once('error', reject);
    proc.once('close', (code) => {
      if (code === 0) resolve(stderr);
      else reject(new Error(`FFmpeg command failed (code ${code}):\n${stderr}`));
    });
  });
}

export function parseFrameMd5Digest(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const parts = line.split(',');
      return (parts[parts.length - 1] ?? '').trim();
    });
}
