'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import type { TimelineData } from '@/lib/studio/schema';
import { runStudioChecks } from '@/lib/studio/checks';
import { studioAudio } from '@/lib/studio/audio-engine';

interface ChecksViewProps {
  timeline: TimelineData;
  determinismResult: { matched: boolean; hashA: string; hashB: string } | null;
  onRunDeterminism: () => void;
  onLoadSyncTest: () => void;
}

export function ChecksView({
  timeline,
  determinismResult,
  onRunDeterminism,
  onLoadSyncTest,
}: ChecksViewProps) {
  const checks = runStudioChecks(timeline, determinismResult ?? undefined);
  const passCount = checks.filter((c) => c.status === 'pass').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;

  return (
    <div className="max-w-[1120px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232936] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Studio Verification Checks
          </h1>
          <p className="text-sm text-[#8B95A7] max-w-2xl">
            Automated quality gates modeled after studio check: caption paging
            invariants, license manifest gate, timing source accuracy, loudness
            target, A/V sync budget, and deterministic frame checksums.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onLoadSyncTest}
            className="h-9 px-3 rounded-md border border-[#2C3445] bg-[#141821] text-xs font-medium text-[#E6E9EF] hover:border-[#F59E0B] transition-colors whitespace-nowrap"
          >
            Load Flash + 1 kHz Test
          </button>
          <button
            type="button"
            onClick={onRunDeterminism}
            className="h-9 px-3.5 flex items-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Run Determinism Check</span>
          </button>
        </div>
      </div>

      {/* Summary line */}
      <div className="flex flex-wrap items-center gap-6 text-sm font-mono tabular-nums">
        <div>
          <span className="text-[#8B95A7]">Passed: </span>
          <span className="text-[#4ADE80] font-semibold">
            {passCount}/{checks.length}
          </span>
        </div>
        <div>
          <span className="text-[#8B95A7]">Failed: </span>
          <span className={failCount > 0 ? 'text-[#F87171] font-semibold' : 'text-[#CBD5E1]'}>
            {failCount}
          </span>
        </div>
        <div>
          <span className="text-[#8B95A7]">Duration: </span>
          <span className="text-[#CBD5E1]">{timeline.duration.toFixed(2)}s</span>
        </div>
        <div>
          <span className="text-[#8B95A7]">Frames: </span>
          <span className="text-[#CBD5E1]">
            {timeline.frameCount} @ {timeline.fps} fps
          </span>
        </div>
      </div>

      {/* Check table */}
      <div className="border border-[#232936] rounded-md bg-[#12151C] divide-y divide-[#1F2532] overflow-hidden">
        {checks.map((check) => {
          const Icon =
            check.status === 'pass'
              ? CheckCircle2
              : check.status === 'warn'
                ? AlertTriangle
                : XCircle;
          const color =
            check.status === 'pass'
              ? 'text-[#4ADE80]'
              : check.status === 'warn'
                ? 'text-[#FBBF24]'
                : 'text-[#F87171]';
          const statusLabel =
            check.status === 'pass'
              ? 'PASS'
              : check.status === 'warn'
                ? 'WARN'
                : 'FAIL';

          return (
            <div
              key={check.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#161B25] transition-colors"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 shrink-0 ${color}`} />
                  <h2 className="text-sm font-medium text-[#F8FAFC]">
                    {check.label}
                  </h2>
                  <span className={`text-[11px] font-mono font-semibold ${color}`}>
                    {statusLabel}
                  </span>
                </div>
                <p className="text-xs text-[#8B95A7] pl-6">{check.details}</p>
              </div>
              <div className="pl-6 sm:pl-0 sm:text-right shrink-0 space-y-0.5 font-mono text-[11px] tabular-nums">
                <div className="text-[#E6E9EF]">{check.measured}</div>
                <div className="text-[#64748B]">Target: {check.target}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Calibration beep quick test */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 border border-[#232936] rounded-md bg-[#12151C]">
        <div>
          <h3 className="text-sm font-medium text-[#F8FAFC]">
            1 kHz Sync Beep Audition
          </h3>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            Fires a pure 1000 Hz calibration tone matching the flash-sync cue template.
          </p>
        </div>
        <button
          type="button"
          onClick={() => studioAudio.playSynthKind('beep', 0)}
          className="h-9 px-3 flex items-center gap-2 rounded-md border border-[#2C3445] bg-[#181C25] text-xs font-medium text-[#E6E9EF] hover:border-[#F59E0B] transition-colors"
        >
          <Play className="w-3.5 h-3.5 fill-current text-[#F59E0B]" />
          <span>Trigger 1 kHz Beep</span>
        </button>
      </div>
    </div>
  );
}
