'use client';

import React from 'react';
import { Download, Play } from 'lucide-react';
import type { TimelineData } from '@/lib/studio/schema';
import { MUSIC_MANIFEST, SFX_MANIFEST } from '@/lib/studio/assets';
import { generateFfmpegMixScript } from '@/lib/studio/checks';
import { studioAudio } from '@/lib/studio/audio-engine';

interface MixViewProps {
  timeline: TimelineData;
  encoder: 'libx264' | 'h264_videotoolbox';
  onDownload: (filename: string, content: string, mime: string) => void;
}

export function MixView({ timeline, encoder, onDownload }: MixViewProps) {
  const mixScript = generateFfmpegMixScript(timeline, encoder);
  const usedSfx = new Set(timeline.sfx.map((s) => s.file.replace(/^sfx\//, '').replace(/\.(wav|mp3)$/i, '')));

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#232936] pb-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Audio Mix Graph & Asset Licenses
          </h1>
          <p className="text-sm text-[#8B95A7] max-w-2xl">
            Final audio runs in one FFmpeg graph built from timeline.json:
            sidechain music ducking, adelay SFX placement, normalize=0 amix,
            and two-pass loudnorm to −14 LUFS integrated.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onDownload('mix.sh', mixScript, 'text/x-shellscript;charset=utf-8')
          }
          className="h-9 px-3.5 flex items-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download mix.sh</span>
        </button>
      </div>

      {/* Bus signal flow summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-px bg-[#232936] border border-[#232936] rounded-md overflow-hidden">
        {[
          {
            step: '01. Narration Bus',
            value: '48 kHz WAV',
            note: '10 ms edge fades · 250 ms pad',
          },
          {
            step: '02. Music Ducking',
            value: timeline.music?.duck ? `${timeline.music.duck_ratio ?? 8}:1 sidechain` : 'Bypassed',
            note: timeline.music
              ? `${timeline.music.gain_db} dB · ${timeline.music.duck_attack_ms ?? 20}/${timeline.music.duck_release_ms ?? 300} ms`
              : 'No music bed configured',
          },
          {
            step: '03. SFX Triggers',
            value: `${timeline.sfx.length} cues`,
            note: 'Sample-exact adelay + gain_db',
          },
          {
            step: '04. Loudness Master',
            value: '−14 LUFS',
            note: '≤ −1 dBTP · LRA 11 · AAC 192k',
          },
        ].map((stage) => (
          <div key={stage.step} className="bg-[#12151C] p-4 space-y-1">
            <div className="text-[11px] font-medium text-[#8B95A7]">
              {stage.step}
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-[#F8FAFC]">
              {stage.value}
            </div>
            <div className="text-xs text-[#64748B]">{stage.note}</div>
          </div>
        ))}
      </div>

      {/* Asset license manifest table */}
      <div className="border border-[#232936] rounded-md bg-[#12151C] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#232936] bg-[#0F1218] flex items-center justify-between">
          <h2 className="text-sm font-medium text-[#F8FAFC]">
            SFX & Music License Manifest
          </h2>
          <span className="text-xs font-mono text-[#8B95A7]">
            Build fails if any referenced asset lacks a license
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#232936] text-[#8B95A7] bg-[#0D1016]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Asset ID</th>
                <th className="py-2.5 px-4 font-medium">File</th>
                <th className="py-2.5 px-4 font-medium">Duration</th>
                <th className="py-2.5 px-4 font-medium">License</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium text-right">Audition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2330]">
              {SFX_MANIFEST.map((asset) => {
                const inUse = usedSfx.has(asset.id);
                const missing = !asset.license.trim();
                return (
                  <tr key={asset.id} className="hover:bg-[#171C27] transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[#F8FAFC] whitespace-nowrap">
                      {asset.id}
                      {inUse && (
                        <span className="ml-2 text-[10px] font-mono text-[#FBBF24]">
                          In episode
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#94A3B8]">
                      {asset.file}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#CBD5E1]">
                      {asset.duration.toFixed(2)}s
                    </td>
                    <td
                      className={`py-2.5 px-4 font-medium ${
                        missing ? 'text-[#F87171]' : 'text-[#4ADE80]'
                      }`}
                    >
                      {missing ? 'Missing — Blocked' : asset.license}
                    </td>
                    <td className="py-2.5 px-4 text-[#8B95A7]">{asset.source}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => studioAudio.playSynthKind(asset.synthKind, 0)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-[#2C3445] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {MUSIC_MANIFEST.map((track) => (
                <tr key={track.id} className="hover:bg-[#171C27] transition-colors">
                  <td className="py-2.5 px-4 font-medium text-[#F8FAFC] whitespace-nowrap">
                    {track.id}
                    {timeline.music?.file === track.file && (
                      <span className="ml-2 text-[10px] font-mono text-[#FBBF24]">
                        In episode
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#94A3B8]">
                    {track.file}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-[#CBD5E1]">
                    {track.duration}s
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[#4ADE80]">
                    {track.license}
                  </td>
                  <td className="py-2.5 px-4 text-[#8B95A7]">
                    {track.source} · {track.bpm} BPM
                  </td>
                  <td className="py-2.5 px-4 text-right text-[#64748B] font-mono text-[11px]">
                    Bed loop
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generated FFmpeg shell command */}
      <div className="border border-[#232936] rounded-md bg-[#12151C] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#232936] bg-[#0F1218] text-xs font-medium text-[#CBD5E1]">
          Generated FFmpeg Mix & Mux Script (mix.sh)
        </div>
        <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#CBD5E1] overflow-x-auto bg-[#0B0D11]">
          {mixScript}
        </pre>
      </div>
    </div>
  );
}
