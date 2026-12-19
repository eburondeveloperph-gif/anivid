'use client';

import React, { useRef, useState } from 'react';
import { Download, Film, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { TimelineData } from '@/lib/studio/schema';
import { generateAss, generateSrt, type CaptionPage } from '@/lib/studio/captions';
import { generateFfmpegMixScript } from '@/lib/studio/checks';
import { renderStudioFrame } from '@/lib/studio/renderer';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  yamlText: string;
  timeline: TimelineData;
  pages: CaptionPage[];
  encoder: 'libx264' | 'h264_videotoolbox';
  onDownload: (filename: string, content: string, mime: string) => void;
  onCaptureThumbnail: () => void;
}

export function ExportModal({
  open,
  onClose,
  yamlText,
  timeline,
  pages,
  encoder,
  onDownload,
  onCaptureThumbnail,
}: ExportModalProps) {
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [renderMessage, setRenderMessage] = useState<string | null>(null);
  const cancelRef = useRef(false);

  if (!open) return null;

  const slug = timeline.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'episode';

  const handleRenderVideo = async () => {
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
      setRenderMessage('MediaRecorder is unavailable in this browser.');
      return;
    }

    cancelRef.current = false;
    setRendering(true);
    setProgress(0);
    setRenderMessage('Rendering deterministic frames from timeline.json...');

    try {
      const offscreen = document.createElement('canvas');
      offscreen.width = timeline.format === 'long' ? 1280 : 720;
      offscreen.height = timeline.format === 'long' ? 720 : 1280;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Could not initialize 2D canvas context.');

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

      const stream = offscreen.captureStream(30);
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 4_500_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });

      recorder.start();

      // Render in real-time stepped slices capped to keep browser responsive
      const sampleRate = 24;
      const totalSteps = Math.max(1, Math.ceil(timeline.duration * sampleRate));
      const scaleX = offscreen.width / timeline.width;
      const scaleY = offscreen.height / timeline.height;

      for (let i = 0; i <= totalSteps; i++) {
        if (cancelRef.current) break;
        const t = (i / totalSteps) * timeline.duration;
        ctx.save();
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
        renderStudioFrame(ctx, timeline, t, { pages });
        ctx.restore();

        setProgress(Math.round((i / totalSteps) * 100));
        await new Promise((r) => setTimeout(r, 1000 / 60));
      }

      recorder.stop();
      const blob = await donePromise;

      if (!cancelRef.current) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setRenderMessage(`Exported ${slug}.webm (${(blob.size / 1024 / 1024).toFixed(2)} MB). Mux with mix.sh for final −14 LUFS MP4.`);
      } else {
        setRenderMessage('Render canceled.');
      }
    } catch (err) {
      setRenderMessage(
        err instanceof Error ? err.message : 'Unable to export video.'
      );
    } finally {
      setRendering(false);
    }
  };

  const artifacts = [
    {
      label: 'episode.yaml',
      note: 'Validated episode script source',
      action: () =>
        onDownload('episode.yaml', yamlText, 'application/x-yaml;charset=utf-8'),
    },
    {
      label: 'timeline.json',
      note: `${timeline.scenes.length} scenes · ${timeline.words.length} words · ${timeline.cues.length} cues`,
      action: () =>
        onDownload(
          'timeline.json',
          JSON.stringify(timeline, null, 2),
          'application/json;charset=utf-8'
        ),
    },
    {
      label: 'captions.srt',
      note: `${pages.length} subtitle pages`,
      action: () =>
        onDownload(
          'captions.srt',
          generateSrt(pages),
          'text/plain;charset=utf-8'
        ),
    },
    {
      label: 'captions.ass',
      note: 'Karaoke \\k centisecond word highlights',
      action: () =>
        onDownload(
          'captions.ass',
          generateAss(timeline, pages),
          'text/plain;charset=utf-8'
        ),
    },
    {
      label: 'mix.sh',
      note: `FFmpeg sidechain ducking + two-pass loudnorm (${encoder})`,
      action: () =>
        onDownload(
          'mix.sh',
          generateFfmpegMixScript(timeline, encoder),
          'text/x-shellscript;charset=utf-8'
        ),
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !rendering) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-lg border border-[#2C3445] bg-[#12151C] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#232936]">
          <div>
            <h2
              id="export-dialog-title"
              className="text-base font-semibold text-[#F8FAFC]"
            >
              Export Build Artifacts
            </h2>
            <p className="text-xs text-[#8B95A7] font-mono mt-0.5 tabular-nums">
              {timeline.format} · {timeline.width}×{timeline.height} ·{' '}
              {timeline.fps} fps · {timeline.duration.toFixed(2)}s
            </p>
          </div>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            aria-label="Close export modal"
            className="h-8 w-8 flex items-center justify-center rounded-md text-[#8B95A7] hover:bg-[#1E2430] hover:text-[#F8FAFC] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Primary Canvas Video Render */}
          <div className="p-4 rounded-md border border-[#2B3345] bg-[#0C0F14] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[#F8FAFC]">
                  Render Canvas Video (.webm)
                </div>
                <p className="text-xs text-[#8B95A7] mt-0.5">
                  Captures frames directly from the deterministic Canvas renderer.
                  Pair with mix.sh locally for final −14 LUFS H.264 MP4 mux.
                </p>
              </div>
              {rendering ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className="h-9 px-3 rounded-md border border-[#59232B] bg-[#241317] text-xs font-medium text-[#FCA5A5] shrink-0"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRenderVideo}
                  className="h-9 px-3.5 flex items-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors shrink-0 whitespace-nowrap"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Render Video</span>
                </button>
              )}
            </div>

            {rendering && (
              <div className="space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-[#1C222E] overflow-hidden">
                  <div
                    className="h-full bg-[#F59E0B] transition-all duration-100"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#FBBF24] tabular-nums">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Rendering {progress}%</span>
                </div>
              </div>
            )}

            {renderMessage && !rendering && (
              <p className="text-xs text-[#CBD5E1] font-mono">{renderMessage}</p>
            )}
          </div>

          {/* Individual Artifacts */}
          <div className="divide-y divide-[#1E2430] border border-[#232936] rounded-md overflow-hidden">
            {artifacts.map((art) => (
              <div
                key={art.label}
                className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#141821]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono font-medium text-[#F8FAFC]">
                    {art.label}
                  </div>
                  <div className="text-[11px] text-[#8B95A7] truncate">
                    {art.note}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={art.action}
                  className="h-8 px-2.5 flex items-center gap-1.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#141821]">
              <div>
                <div className="text-xs font-mono font-medium text-[#F8FAFC]">
                  thumbnail.png
                </div>
                <div className="text-[11px] text-[#8B95A7]">
                  Current preview frame snapshot
                </div>
              </div>
              <button
                type="button"
                onClick={onCaptureThumbnail}
                className="h-8 px-2.5 flex items-center gap-1.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] transition-colors shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>

          <div className="rounded-md border border-[#232936] bg-[#0B0D11] p-3 space-y-1.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#8B95A7]">
              Headless CLI Render (Playwright + FFmpeg raw RGBA pipe)
            </div>
            <pre className="text-[11px] font-mono text-[#E2E8F0] overflow-x-auto whitespace-pre">
{`npx tsx packages/studio-render/src/cli.ts \\
  --timeline build/timeline.json \\
  --out build/${slug}.mp4 \\
  --mux build/mix.m4a \\
  --encoder ${encoder}`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
