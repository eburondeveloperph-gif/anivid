'use client';

import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { TimelineData } from '@/lib/studio/schema';
import {
  auditCaptionPages,
  generateAss,
  generateChapterMarkers,
  generateSrt,
  type CaptionPage,
} from '@/lib/studio/captions';

interface SubtitlesViewProps {
  timeline: TimelineData;
  pages: CaptionPage[];
  onSeekToStudio: (time: number) => void;
  onDownload: (filename: string, content: string, mime: string) => void;
}

export function SubtitlesView({
  timeline,
  pages,
  onSeekToStudio,
  onDownload,
}: SubtitlesViewProps) {
  const [formatTab, setFormatTab] = useState<'srt' | 'ass' | 'chapters'>('ass');
  const [copied, setCopied] = useState(false);

  const srt = generateSrt(pages);
  const ass = generateAss(timeline, pages);
  const chapters = generateChapterMarkers(timeline);
  const audit = auditCaptionPages(timeline, pages);

  const activeText =
    formatTab === 'srt' ? srt : formatTab === 'ass' ? ass : chapters;
  const activeFilename =
    formatTab === 'srt'
      ? 'captions.srt'
      : formatTab === 'ass'
        ? 'captions.ass'
        : 'chapters.txt';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232936] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Karaoke Subtitles & Sidecars
          </h1>
          <p className="text-sm text-[#8B95A7] max-w-2xl">
            Generated from the exact same page list as the burned-in Canvas
            captions so SRT, ASS karaoke tags, and rendered frames cannot drift.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-[#94A3B8]">
          <span>{audit.pageCount} pages</span>
          <span aria-hidden="true">·</span>
          <span>
            {audit.totalPagedWords}/{audit.totalInputWords} words
          </span>
          <span aria-hidden="true">·</span>
          <span className={audit.valid ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
            {audit.valid ? 'Invariants pass' : 'Invariant mismatch'}
          </span>
        </div>
      </div>

      {/* Sidecar code viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 border border-[#232936] rounded-md bg-[#12151C] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#232936] bg-[#0F1218]">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'ass', label: 'ASS (Karaoke \\k)' },
                  { id: 'srt', label: 'SRT Sidecar' },
                  { id: 'chapters', label: 'Chapters' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormatTab(tab.id)}
                  className={`px-3 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    formatTab === tab.id
                      ? 'bg-[#F59E0B] text-[#0B0D11] font-semibold'
                      : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-2.5 flex items-center gap-1.5 rounded border border-[#2C3445] text-xs text-[#CBD5E1] hover:border-[#F59E0B] transition-colors"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onDownload(activeFilename, activeText, 'text/plain;charset=utf-8')
                }
                className="h-8 px-2.5 flex items-center gap-1.5 rounded bg-[#1D2432] text-xs font-medium text-[#F8FAFC] hover:bg-[#273144] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
          <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#CBD5E1] overflow-x-auto max-h-[460px] bg-[#0B0D11]">
            {activeText}
          </pre>
        </div>

        {/* Paging audit table */}
        <div className="lg:col-span-5 border border-[#232936] rounded-md bg-[#12151C] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#232936] bg-[#0F1218] flex items-center justify-between">
            <h2 className="text-sm font-medium text-[#F8FAFC]">
              Page Schedule
            </h2>
            <span className="text-[11px] font-mono text-[#8B95A7] tabular-nums">
              {timeline.captions.style} · max {timeline.captions.max_words}
            </span>
          </div>
          <div className="max-h-[460px] overflow-y-auto divide-y divide-[#1D2330]">
            {pages.map((page) => (
              <button
                key={page.index}
                type="button"
                onClick={() => onSeekToStudio(page.firstWordStart)}
                className="w-full text-left px-4 py-2.5 hover:bg-[#171C27] transition-colors flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#E6E9EF]">
                    {page.text}
                  </div>
                  <div className="text-[11px] font-mono text-[#64748B] mt-0.5 tabular-nums">
                    {page.sceneId} · {page.words.length} words
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[#FBBF24] tabular-nums shrink-0">
                  {page.start.toFixed(2)}–{page.end.toFixed(2)}s
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
