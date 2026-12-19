'use client';

import React, { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TimelineData } from '@/lib/studio/schema';
import type { CaptionPage } from '@/lib/studio/captions';
import { getSceneAtTime, renderStudioFrame } from '@/lib/studio/renderer';
import { formatTimecode, secondsToFrame } from '@/lib/studio/timeline';

interface StagePreviewProps {
  timeline: TimelineData;
  pages: CaptionPage[];
  currentTime: number;
  isPlaying: boolean;
  showSafeZone: boolean;
  audioEnabled: boolean;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleSafeZone: () => void;
  onToggleAudio: () => void;
}

export function StagePreview({
  timeline,
  pages,
  currentTime,
  isPlaying,
  showSafeZone,
  audioEnabled,
  canvasRef,
  onTogglePlay,
  onSeek,
  onToggleSafeZone,
  onToggleAudio,
}: StagePreviewProps) {
  const fontsReadyRef = useRef(false);

  // Wait for document.fonts.ready before painting frame 0 (spec requirement)
  useEffect(() => {
    let active = true;
    const drawNow = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderStudioFrame(ctx, timeline, currentTime, { showSafeZone, pages });
    };

    if (!fontsReadyRef.current && typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        if (!active) return;
        fontsReadyRef.current = true;
        drawNow();
      });
    }
    drawNow();

    return () => {
      active = false;
    };
  }, [timeline, pages, currentTime, showSafeZone, canvasRef]);

  const { scene } = getSceneAtTime(timeline, currentTime);
  const currentFrame = secondsToFrame(currentTime, timeline.fps);
  const isVertical = timeline.height > timeline.width;
  const frameStep = 1 / timeline.fps;

  return (
    <section
      aria-label="Preview stage"
      className="flex flex-col h-full min-h-0 bg-[#0B0D11]"
    >
      {/* Top quiet context bar */}
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-[#232936] bg-[#0F1218] text-xs text-[#8B95A7]">
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="text-[#E6E9EF] font-medium truncate">
            {scene.id}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#94A3B8] shrink-0">
            {scene.template}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono tabular-nums shrink-0 whitespace-nowrap">
          <span>
            {timeline.width}×{timeline.height}
          </span>
          <span aria-hidden="true">·</span>
          <span>{timeline.fps} fps</span>
          <span aria-hidden="true">·</span>
          <span>seed {timeline.seed}</span>
        </div>
      </div>

      {/* Canvas stage viewport */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
        <div
          className={`relative flex items-center justify-center max-h-full max-w-full shadow-[0_24px_60px_rgba(0,0,0,0.65)] ring-1 ring-[#2B3344] rounded-md overflow-hidden bg-[#07090E] ${
            isVertical ? 'h-full aspect-[9/16]' : 'w-full max-w-[880px] aspect-[16/9]'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={timeline.width}
            height={timeline.height}
            data-testid="studio-canvas"
            data-frame={currentFrame}
            data-scene={scene.id}
            data-format={timeline.format}
            className="w-full h-full block"
          />
        </div>
      </div>

      {/* Transport bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-[#232936] bg-[#12151C]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Restart playback"
            className="h-9 w-9 flex items-center justify-center rounded-md text-[#CBD5E1] hover:bg-[#1E2430] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - frameStep))}
            aria-label="Step back one frame"
            className="h-9 w-9 flex items-center justify-center rounded-md text-[#CBD5E1] hover:bg-[#1E2430] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            className="h-9 px-4 flex items-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]"
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              onSeek(Math.min(timeline.duration, currentTime + frameStep))
            }
            aria-label="Step forward one frame"
            className="h-9 w-9 flex items-center justify-center rounded-md text-[#CBD5E1] hover:bg-[#1E2430] hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
          <span className="text-[#F8FAFC] font-medium" data-testid="timecode">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-[#64748B]">/</span>
          <span className="text-[#8B95A7]">
            {formatTimecode(timeline.duration)}
          </span>
          <span className="hidden sm:inline text-[#64748B]" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline text-[#8B95A7]">
            f {currentFrame} / {timeline.frameCount}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSafeZone}
            aria-pressed={showSafeZone}
            aria-label="Toggle safe zone guides"
            className={`h-8 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
              showSafeZone
                ? 'bg-[#F59E0B]/15 text-[#FBBF24] ring-1 ring-[#F59E0B]/40'
                : 'text-[#8B95A7] hover:bg-[#1E2430] hover:text-[#E6E9EF]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Safe Zone</span>
          </button>
          <button
            type="button"
            onClick={onToggleAudio}
            aria-pressed={audioEnabled}
            aria-label={audioEnabled ? 'Mute preview audio' : 'Unmute preview audio'}
            className={`h-8 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
              audioEnabled
                ? 'bg-[#1E2430] text-[#E6E9EF]'
                : 'text-[#8B95A7] hover:bg-[#1E2430] hover:text-[#E6E9EF]'
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[#F59E0B]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>Audio</span>
          </button>
        </div>
      </div>
    </section>
  );
}
