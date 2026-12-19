'use client';

import React, { useMemo, useRef } from 'react';
import type { TimelineData } from '@/lib/studio/schema';
import type { CaptionPage } from '@/lib/studio/captions';
import { formatTimecode, generateSceneWaveform } from '@/lib/studio/timeline';

interface TimelineDockProps {
  timeline: TimelineData;
  pages: CaptionPage[];
  currentTime: number;
  onSeek: (time: number) => void;
}

export function TimelineDock({
  timeline,
  pages,
  currentTime,
  onSeek,
}: TimelineDockProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const totalDur = Math.max(0.1, timeline.duration);
  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / totalDur) * 100))}%`;

  const sceneWaveforms = useMemo(() => {
    return timeline.scenes.map((scene) => {
      const bars = Math.max(18, Math.round((scene.duration / totalDur) * 120));
      return {
        id: scene.id,
        values: generateSceneWaveform(scene, timeline.words, bars),
      };
    });
  }, [timeline, totalDur]);

  const ticks = useMemo(() => {
    const step = totalDur > 25 ? 5 : totalDur > 10 ? 2 : 1;
    const arr: number[] = [];
    for (let t = 0; t <= totalDur; t += step) {
      arr.push(t);
    }
    return arr;
  }, [totalDur]);

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * totalDur).toFixed(3)));
  };

  return (
    <section
      aria-label="Multi-track timeline"
      className="border-t border-[#232936] bg-[#101319] select-none shrink-0"
    >
      <div className="grid grid-cols-[108px_1fr] min-w-0">
        {/* Track Labels */}
        <div className="border-r border-[#232936] text-[11px] font-medium text-[#8B95A7] flex flex-col">
          <div className="h-6 border-b border-[#232936] px-3 flex items-center font-mono text-[10px] text-[#64748B]">
            TIMELINE
          </div>
          <div className="h-9 border-b border-[#1B202C] px-3 flex items-center">
            Scenes
          </div>
          <div className="h-12 border-b border-[#1B202C] px-3 flex items-center">
            Narration
          </div>
          <div className="h-7 border-b border-[#1B202C] px-3 flex items-center">
            Cues · SFX
          </div>
          <div className="h-8 px-3 flex items-center">Captions</div>
        </div>

        {/* Scrubbable tracks */}
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Timeline playhead"
          aria-valuemin={0}
          aria-valuemax={Number(totalDur.toFixed(2))}
          aria-valuenow={Number(currentTime.toFixed(2))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeek(Math.min(totalDur, currentTime + 0.25));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(Math.max(0, currentTime - 0.25));
            }
          }}
          onPointerDown={(e) => {
            seekFromClientX(e.clientX);
            const onMove = (ev: PointerEvent) => seekFromClientX(ev.clientX);
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
          className="relative overflow-hidden cursor-ew-resize focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#F59E0B]"
        >
          {/* Ruler */}
          <div className="relative h-6 border-b border-[#232936] bg-[#0C0F14]">
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute top-0 bottom-0 border-l border-[#232936] pl-1 flex items-center font-mono text-[10px] text-[#64748B] tabular-nums"
                style={{ left: pct(t) }}
              >
                {formatTimecode(t)}
              </div>
            ))}
          </div>

          {/* Scenes row */}
          <div className="relative h-9 border-b border-[#1B202C]">
            {timeline.scenes.map((scene) => {
              const isActive =
                currentTime >= scene.start && currentTime <= scene.end;
              return (
                <div
                  key={scene.id}
                  style={{
                    left: pct(scene.start),
                    width: pct(scene.duration),
                  }}
                  title={`${scene.id} (${scene.template}) · ${scene.duration.toFixed(2)}s`}
                  className={`absolute top-1 bottom-1 rounded-[4px] border px-2 flex items-center gap-1.5 overflow-hidden text-[11px] transition-colors ${
                    isActive
                      ? 'bg-[#1D2636] border-[#F59E0B]/60 text-[#F8FAFC]'
                      : 'bg-[#161B24] border-[#2A3242] text-[#CBD5E1]'
                  }`}
                >
                  <span className="font-mono text-[10px] text-[#F59E0B] shrink-0">
                    {scene.index + 1}
                  </span>
                  <span className="truncate font-medium">{scene.id}</span>
                  <span className="hidden md:inline truncate text-[10px] text-[#64748B] ml-auto font-mono">
                    {scene.template}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Narration Waveform row */}
          <div className="relative h-12 border-b border-[#1B202C]">
            {timeline.scenes.map((scene, idx) => {
              const wave = sceneWaveforms[idx]?.values ?? [];
              return (
                <div
                  key={scene.id}
                  style={{
                    left: pct(scene.start),
                    width: pct(scene.duration),
                  }}
                  className="absolute top-1 bottom-1 bg-[#141A24] border border-[#232D3F] rounded-[4px] px-1 flex items-center gap-[2px] overflow-hidden"
                >
                  {wave.map((amp, bIdx) => (
                    <span
                      key={bIdx}
                      className="flex-1 min-w-[1px] rounded-full bg-[#38BDF8]/65"
                      style={{ height: `${Math.round(Math.max(10, amp * 88))}%` }}
                    />
                  ))}
                </div>
              );
            })}
            {/* Word onset tick markers */}
            {timeline.words.map((w) => (
              <span
                key={w.index}
                title={`${w.text} (${w.start.toFixed(2)}s)`}
                style={{ left: pct(w.start) }}
                className="absolute bottom-0 h-1.5 w-[1px] bg-[#E2E8F0]/35 pointer-events-none"
              />
            ))}
          </div>

          {/* Cues + SFX row */}
          <div className="relative h-7 border-b border-[#1B202C]">
            {timeline.cues.map((cue) => (
              <div
                key={`${cue.sceneId}-${cue.id}`}
                style={{ left: pct(cue.time) }}
                title={`cue:${cue.id} at ${cue.time.toFixed(2)}s`}
                className="absolute top-1 -translate-x-1/2 px-1 py-0.5 rounded-[3px] bg-[#F59E0B]/20 border border-[#F59E0B]/60 text-[9px] font-mono text-[#FCD34D] whitespace-nowrap"
              >
                {cue.id}
              </div>
            ))}
            {timeline.sfx.map((s) => (
              <div
                key={s.id}
                style={{ left: pct(s.time) }}
                title={`SFX: ${s.file} (${s.time.toFixed(2)}s)`}
                className="absolute bottom-0.5 -translate-x-1/2 w-2 h-2 rotate-45 bg-[#34D399] border border-[#064E3B]"
              />
            ))}
          </div>

          {/* Caption pages row */}
          <div className="relative h-8">
            {pages.map((page) => {
              const active =
                currentTime >= page.start && currentTime <= page.end;
              return (
                <div
                  key={page.index}
                  style={{
                    left: pct(page.start),
                    width: pct(page.end - page.start),
                  }}
                  title={page.text}
                  className={`absolute top-1.5 bottom-1.5 rounded-[3px] px-1.5 flex items-center text-[10px] overflow-hidden whitespace-nowrap border ${
                    active
                      ? 'bg-[#F59E0B]/20 border-[#F59E0B]/70 text-[#FEF3C7]'
                      : 'bg-[#171B24] border-[#262E3D] text-[#94A3B8]'
                  }`}
                >
                  <span className="truncate">{page.text}</span>
                </div>
              );
            })}
          </div>

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-[2px] bg-[#F59E0B] pointer-events-none z-10"
            style={{ left: pct(currentTime) }}
          >
            <div className="w-2.5 h-2.5 -ml-[4px] bg-[#F59E0B] rotate-45 -mt-1" />
          </div>
        </div>
      </div>
    </section>
  );
}
