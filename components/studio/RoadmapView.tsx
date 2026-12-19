'use client';

import React from 'react';
import { CheckSquare, Square } from 'lucide-react';
import type { RoadmapPhase } from '@/lib/studio/samples';

interface RoadmapViewProps {
  phases: RoadmapPhase[];
  onToggleTask: (phaseId: string, taskId: string) => void;
  decisions: {
    voiceServer: string;
    stickmanSource: string;
    githubOrg: string;
  };
  onUpdateDecisions: (patch: Partial<RoadmapViewProps['decisions']>) => void;
}

export function RoadmapView({
  phases,
  onToggleTask,
  decisions,
  onUpdateDecisions,
}: RoadmapViewProps) {
  const totalTasks = phases.reduce((acc, p) => acc + p.tasks.length, 0);
  const completedTasks = phases.reduce(
    (acc, p) => acc + p.tasks.filter((t) => t.done).length,
    0
  );

  return (
    <div className="max-w-[1120px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232936] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Fork Plan & Phase Tracker
          </h1>
          <p className="text-sm text-[#8B95A7] max-w-2xl">
            Motion Canvas v3.17.1 fork roadmap (Dec 19, 2026). Riskiest spikes
            first: headless rendering and word timing before UI polish. Progress
            saves automatically in your browser.
          </p>
        </div>
        <div className="text-sm font-mono tabular-nums text-[#FBBF24]">
          {completedTasks}/{totalTasks} tasks complete
        </div>
      </div>

      {/* Open Decisions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 border border-[#232936] rounded-md bg-[#12151C] space-y-2">
          <label
            htmlFor="decision-voice"
            className="text-xs font-medium text-[#CBD5E1] block"
          >
            Filipino / Taglish voice server
          </label>
          <select
            id="decision-voice"
            value={decisions.voiceServer}
            onChange={(e) => onUpdateDecisions({ voiceServer: e.target.value })}
            className="w-full h-9 rounded-md bg-[#0B0D11] border border-[#283040] px-2.5 text-xs text-[#E6E9EF]"
          >
            <option value="Voicebox">Voicebox</option>
            <option value="ZONOS">ZONOS</option>
            <option value="FinalVoice">FinalVoice</option>
          </select>
        </div>
        <div className="p-4 border border-[#232936] rounded-md bg-[#12151C] space-y-2">
          <label
            htmlFor="decision-stickman"
            className="text-xs font-medium text-[#CBD5E1] block"
          >
            Stickman rig strategy
          </label>
          <select
            id="decision-stickman"
            value={decisions.stickmanSource}
            onChange={(e) => onUpdateDecisions({ stickmanSource: e.target.value })}
            className="w-full h-9 rounded-md bg-[#0B0D11] border border-[#283040] px-2.5 text-xs text-[#E6E9EF]"
          >
            <option value="Rebuild as Motion Canvas nodes">
              Rebuild as Motion Canvas nodes
            </option>
            <option value="Reuse Stickman-Studio assets">
              Reuse Stickman-Studio assets
            </option>
          </select>
        </div>
        <div className="p-4 border border-[#232936] rounded-md bg-[#12151C] space-y-2">
          <label
            htmlFor="decision-org"
            className="text-xs font-medium text-[#CBD5E1] block"
          >
            GitHub account or org
          </label>
          <input
            id="decision-org"
            type="text"
            placeholder="e.g. eburondeveloper/studio"
            value={decisions.githubOrg}
            onChange={(e) => onUpdateDecisions({ githubOrg: e.target.value })}
            className="w-full h-9 rounded-md bg-[#0B0D11] border border-[#283040] px-2.5 text-xs font-mono text-[#E6E9EF]"
          />
        </div>
      </div>

      {/* Phase cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {phases.map((phase) => {
          const doneCount = phase.tasks.filter((t) => t.done).length;
          return (
            <section
              key={phase.id}
              className="border border-[#232936] rounded-md bg-[#12151C] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-mono text-[#F59E0B]">
                    {phase.phase} · {phase.size}
                  </div>
                  <h2 className="text-base font-semibold text-[#F8FAFC] mt-0.5">
                    {phase.title}
                  </h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#8B95A7] shrink-0">
                  {doneCount}/{phase.tasks.length}
                </span>
              </div>

              <div className="space-y-2">
                {phase.tasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onToggleTask(phase.id, task.id)}
                    aria-pressed={task.done}
                    className="w-full flex items-start gap-2.5 text-left text-xs leading-relaxed group focus-visible:outline-none focus-visible:text-[#FBBF24]"
                  >
                    {task.done ? (
                      <CheckSquare className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-[#475569] group-hover:text-[#94A3B8] shrink-0 mt-0.5" />
                    )}
                    <span
                      className={
                        task.done
                          ? 'text-[#64748B] line-through'
                          : 'text-[#CBD5E1] group-hover:text-[#F8FAFC]'
                      }
                    >
                      {task.text}
                    </span>
                  </button>
                ))}
              </div>

              <p className="text-[11px] text-[#8B95A7] border-t border-[#1E2430] pt-3">
                <span className="text-[#CBD5E1] font-medium">Accept when:</span>{' '}
                {phase.acceptCriteria}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
