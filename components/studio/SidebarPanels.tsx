'use client';

import React, { useRef } from 'react';
import {
  AlertCircle,
  Captions,
  Download,
  FileCode2,
  Film,
  Mic,
  Play,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import {
  FORMAT_PRESETS,
  type CaptionPosition,
  type CaptionStyle,
  type FormatPresetName,
  type TimelineData,
  type YamlDiagnostic,
} from '@/lib/studio/schema';
import { MUSIC_MANIFEST, SFX_MANIFEST, VOICE_CATALOG } from '@/lib/studio/assets';
import { SAMPLE_EPISODES } from '@/lib/studio/samples';
import { studioAudio } from '@/lib/studio/audio-engine';

export type SidebarTab = 'script' | 'voice' | 'captions' | 'sfx' | 'render';

interface SidebarPanelsProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  yamlText: string;
  onYamlChange: (next: string) => void;
  activeSampleId: string;
  onSelectSample: (sampleId: string) => void;
  diagnostics: YamlDiagnostic[];
  timeline: TimelineData;
  onSeek: (time: number) => void;
  onRegenerateScene: (contentHash: string) => void;
  onRebuildAllTts: () => void;
  onPatchYaml: (updater: (current: string) => string) => void;
  encoder: 'libx264' | 'h264_videotoolbox';
  onEncoderChange: (enc: 'libx264' | 'h264_videotoolbox') => void;
  onOpenExport: () => void;
  onCaptureThumbnail: () => void;
}

const TABS: Array<{ id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'script', label: 'Script', icon: FileCode2 },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'captions', label: 'Captions', icon: Captions },
  { id: 'sfx', label: 'SFX', icon: Volume2 },
  { id: 'render', label: 'Render', icon: Film },
];

export function SidebarPanels({
  activeTab,
  onTabChange,
  yamlText,
  onYamlChange,
  activeSampleId,
  onSelectSample,
  diagnostics,
  timeline,
  onSeek,
  onRegenerateScene,
  onRebuildAllTts,
  onPatchYaml,
  encoder,
  onEncoderChange,
  onOpenExport,
  onCaptureThumbnail,
}: SidebarPanelsProps) {
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const lineCount = yamlText.split('\n').length;
  const errorLines = new Set(diagnostics.filter((d) => d.severity === 'error').map((d) => d.line));

  const updateYamlKey = (pattern: RegExp, replacement: string, fallbackInsert?: string) => {
    onPatchYaml((curr) => {
      if (pattern.test(curr)) {
        return curr.replace(pattern, replacement);
      }
      if (fallbackInsert) {
        return `${fallbackInsert}\n${curr}`;
      }
      return curr;
    });
  };

  const cacheHits = timeline.scenes.filter((s) => s.cacheHit).length;

  return (
    <aside className="flex flex-col h-full min-h-0 border-r border-[#232936] bg-[#12151C]">
      {/* Studio sidebar tab strip */}
      <div
        role="tablist"
        aria-label="Studio tools"
        className="flex items-center border-b border-[#232936] bg-[#0F1218] px-1.5 overflow-x-auto"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2.5 text-[11px] sm:text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F59E0B] ${
                active
                  ? 'border-[#F59E0B] text-[#F8FAFC]'
                  : 'border-transparent text-[#8B95A7] hover:text-[#E6E9EF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {activeTab === 'script' && (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Sample switcher */}
            <div className="p-3 border-b border-[#232936] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sample-select"
                  className="text-xs font-medium text-[#CBD5E1]"
                >
                  Episode Script
                </label>
                <span className="text-[11px] font-mono text-[#8B95A7] tabular-nums">
                  {timeline.scenes.length} scenes · {timeline.words.length} words
                </span>
              </div>
              <select
                id="sample-select"
                value={activeSampleId}
                onChange={(e) => onSelectSample(e.target.value)}
                className="w-full h-9 rounded-md bg-[#0B0D11] border border-[#283040] px-2.5 text-xs text-[#E6E9EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
              >
                {SAMPLE_EPISODES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.formatLabel})
                  </option>
                ))}
              </select>
            </div>

            {/* Line-numbered YAML Editor */}
            <div className="relative flex-1 min-h-[340px] flex bg-[#0B0D11] font-mono text-[12px] leading-[1.6] overflow-auto border-b border-[#232936]">
              <div
                aria-hidden="true"
                className="sticky left-0 py-3 px-2.5 text-right select-none bg-[#0D1016] border-r border-[#1F2532] text-[#525E75] tabular-nums shrink-0"
              >
                {Array.from({ length: lineCount }).map((_, idx) => {
                  const ln = idx + 1;
                  const hasErr = errorLines.has(ln);
                  return (
                    <div
                      key={ln}
                      className={hasErr ? 'text-[#F87171] font-semibold' : ''}
                    >
                      {ln}
                    </div>
                  );
                })}
              </div>
              <textarea
                ref={editorRef}
                aria-label="Episode YAML editor"
                spellCheck={false}
                value={yamlText}
                onChange={(e) => onYamlChange(e.target.value)}
                className="flex-1 w-full min-w-[300px] p-3 bg-transparent text-[#DCE3F0] resize-none outline-none leading-[1.6] font-mono text-[12px] whitespace-pre"
              />
            </div>

            {/* Live validation diagnostics */}
            {diagnostics.length > 0 && (
              <div
                role="alert"
                className="p-3 bg-[#241317] border-b border-[#59232B] space-y-1.5"
              >
                {diagnostics.map((d, idx) => (
                  <div
                    key={`${d.line}-${idx}`}
                    className="flex items-start gap-2 text-xs text-[#FCA5A5]"
                  >
                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-mono font-semibold text-[#FECACA]">
                        Line {d.line}
                      </span>{' '}
                      <span className="text-[#FDA4AF]/90">({d.path})</span>:{' '}
                      {d.message}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Scene cache strip */}
            <div className="p-2.5 space-y-1.5 shrink-0 max-h-[196px] overflow-y-auto">
              <div className="flex items-center justify-between text-[11px] px-0.5">
                <span className="font-medium text-[#CBD5E1]">Scene Cache</span>
                <span className="font-mono text-[#8B95A7] tabular-nums">
                  {cacheHits}/{timeline.scenes.length} cached
                </span>
              </div>
              <div className="divide-y divide-[#1E2430] border border-[#232936] rounded-md overflow-hidden">
                {timeline.scenes.map((scene) => (
                  <div
                    key={scene.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#141821] hover:bg-[#181D28] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSeek(scene.start)}
                      className="text-left min-w-0 flex-1 flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:text-[#FBBF24]"
                    >
                      <span className="text-xs font-medium text-[#E6E9EF] truncate">
                        {scene.id}{' '}
                        <span className="font-normal text-[#8B95A7] font-mono text-[10px]">
                          · {scene.template}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono text-[#64748B] tabular-nums shrink-0">
                        {scene.start.toFixed(1)}s ·{' '}
                        <span
                          className={
                            scene.cacheHit ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
                          }
                        >
                          {scene.cacheHit ? 'hit' : 'fresh'}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRegenerateScene(scene.contentHash)}
                      title={`Rebuild TTS hash for ${scene.id}`}
                      aria-label={`Regenerate TTS for ${scene.id}`}
                      className="h-6 w-6 flex items-center justify-center rounded text-[#8B95A7] hover:bg-[#232A38] hover:text-[#F8FAFC] transition-colors shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'voice' && (
          <div className="p-4 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Narration Engine
                </h2>
                <p className="text-xs text-[#8B95A7] mt-0.5">
                  Narration sets the clock. Content hashes skip unchanged scenes.
                </p>
              </div>
              <button
                type="button"
                onClick={onRebuildAllTts}
                className="h-8 px-2.5 rounded-md bg-[#181C25] border border-[#2C3445] text-xs font-medium text-[#E6E9EF] hover:border-[#F59E0B] transition-colors whitespace-nowrap shrink-0"
              >
                Mark Cached
              </button>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="voice-speed"
                className="flex items-center justify-between text-xs font-medium text-[#CBD5E1]"
              >
                <span>Speaking Speed</span>
                <span className="font-mono tabular-nums text-[#FBBF24]">
                  {timeline.voice.speed.toFixed(2)}×
                </span>
              </label>
              <input
                id="voice-speed"
                type="range"
                min={0.7}
                max={1.5}
                step={0.02}
                value={timeline.voice.speed}
                onChange={(e) => {
                  const val = Number(e.target.value).toFixed(2);
                  updateYamlKey(/(^\s*speed:\s*)[0-9.]+/m, `$1${val}`);
                }}
                className="w-full"
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-medium text-[#CBD5E1]">
                Available Voices
              </h3>
              <div className="divide-y divide-[#1F2532] border border-[#232936] rounded-md overflow-hidden">
                {VOICE_CATALOG.map((voice) => {
                  const selected =
                    timeline.voice.engine === voice.engine &&
                    timeline.voice.id === voice.id;
                  return (
                    <div
                      key={`${voice.engine}-${voice.id}`}
                      className={`p-3 transition-colors ${
                        selected ? 'bg-[#1D2330]' : 'bg-[#141821] hover:bg-[#171C26]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onPatchYaml((curr) =>
                              curr
                                .replace(/(^\s*engine:\s*)[a-zA-Z0-9_-]+/m, `$1${voice.engine}`)
                                .replace(/(^\s*id:\s*)[a-zA-Z0-9_-]+/m, `$1${voice.id}`)
                            );
                          }}
                          className="text-left flex-1 min-w-0 focus-visible:outline-none"
                        >
                          <div className="text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                            <span>{voice.label}</span>
                            {selected && (
                              <span className="text-[10px] font-mono text-[#FBBF24]">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#8B95A7] mt-0.5">
                            {voice.engine} · {voice.id} · {voice.timings}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            studioAudio.speakLine(
                              timeline.scenes[0]?.narrationClean ??
                                'Testing narration voice preview.',
                              timeline.voice.speed
                            )
                          }
                          aria-label={`Preview ${voice.label}`}
                          className="h-7 w-7 flex items-center justify-center rounded border border-[#2C3445] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] transition-colors shrink-0"
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#8B95A7] mt-1.5 leading-relaxed">
                        {voice.notes} License: {voice.license}.
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'captions' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Karaoke Captions
              </h2>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Burned-in Canvas captions, .srt, and .ass share one page list.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#CBD5E1]">
                Style Preset
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#0B0D11] border border-[#232936]">
                {(['karaoke-pop', 'boxed', 'classic'] as CaptionStyle[]).map(
                  (style) => {
                    const active = timeline.captions.style === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        onClick={() =>
                          updateYamlKey(/(^\s*style:\s*)[a-z-]+/m, `$1${style}`)
                        }
                        className={`py-2 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#F59E0B] text-[#0B0D11] font-semibold'
                            : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                        }`}
                      >
                        {style}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="max-words"
                className="flex items-center justify-between text-xs font-medium text-[#CBD5E1]"
              >
                <span>Max Words Per Page</span>
                <span className="font-mono tabular-nums text-[#FBBF24]">
                  {timeline.captions.max_words}
                </span>
              </label>
              <input
                id="max-words"
                type="range"
                min={2}
                max={12}
                step={1}
                value={timeline.captions.max_words}
                onChange={(e) =>
                  updateYamlKey(
                    /(^\s*max_words:\s*)\d+/m,
                    `$1${Number(e.target.value)}`
                  )
                }
                className="w-full"
              />
              <p className="text-[11px] text-[#8B95A7]">
                Default 3 for vertical video; classic mode wraps to 2 lines (~32 chars).
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#CBD5E1]">
                Vertical Position
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#0B0D11] border border-[#232936]">
                {(['lower-third', 'center', 'bottom'] as CaptionPosition[]).map(
                  (pos) => {
                    const active = timeline.captions.position === pos;
                    return (
                      <button
                        key={pos}
                        type="button"
                        onClick={() =>
                          updateYamlKey(
                            /(^\s*position:\s*)[a-z-]+/m,
                            `$1${pos}`
                          )
                        }
                        className={`py-2 px-2 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#1E2534] text-[#F8FAFC] ring-1 ring-[#F59E0B]/60'
                            : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                        }`}
                      >
                        {pos}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="border-t border-[#232936] pt-4 space-y-1.5 text-xs text-[#8B95A7]">
              <div className="flex justify-between font-mono tabular-nums">
                <span>Lead-in / Tail-out</span>
                <span className="text-[#CBD5E1]">−80 ms / +150 ms</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span>Pause Break Threshold</span>
                <span className="text-[#CBD5E1]">&gt; 300 ms</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span>Active Pop Curve</span>
                <span className="text-[#CBD5E1]">1.0 → 1.15 → 1.08</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'sfx' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Sound Effects & Music Bed
              </h2>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Audition local assets synthesized via Web Audio API.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#CBD5E1]">
                Music Bed & Ducking
              </div>
              <select
                aria-label="Background music track"
                value={timeline.music?.file ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  updateYamlKey(
                    /(^\s*file:\s*music\/[^\n]+)/m,
                    `  file: ${val}`
                  );
                }}
                className="w-full h-9 rounded-md bg-[#0B0D11] border border-[#283040] px-2.5 text-xs text-[#E6E9EF]"
              >
                {MUSIC_MANIFEST.map((m) => (
                  <option key={m.id} value={m.file}>
                    {m.label} ({m.license})
                  </option>
                ))}
              </select>
              {timeline.music && (
                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between text-xs text-[#CBD5E1]">
                    <span>Music Gain</span>
                    <span className="font-mono tabular-nums text-[#FBBF24]">
                      {timeline.music.gain_db} dB
                    </span>
                  </label>
                  <input
                    type="range"
                    min={-36}
                    max={-6}
                    step={1}
                    value={timeline.music.gain_db}
                    onChange={(e) =>
                      updateYamlKey(
                        /(^\s*gain_db:\s*)-?\d+/m,
                        `$1${Number(e.target.value)}`
                      )
                    }
                    className="w-full"
                  />
                  <label className="flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={timeline.music.duck}
                      onChange={(e) =>
                        updateYamlKey(
                          /(^\s*duck:\s*)(true|false)/m,
                          `$1${e.target.checked}`
                        )
                      }
                      className="rounded border-[#323A4B] bg-[#0B0D11] accent-[#F59E0B]"
                    />
                    <span>Sidechain duck under narration (8:1, 20ms/300ms)</span>
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#CBD5E1]">
                SFX Library Manifest
              </div>
              <div className="divide-y divide-[#1F2532] border border-[#232936] rounded-md overflow-hidden">
                {SFX_MANIFEST.map((asset) => {
                  const missing = !asset.license.trim();
                  return (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141821]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#E6E9EF] truncate">
                          {asset.id}
                        </div>
                        <div className="text-[11px] font-mono truncate">
                          <span className="text-[#8B95A7]">
                            {asset.duration.toFixed(2)}s
                          </span>
                          <span className="text-[#525E75]"> · </span>
                          <span
                            className={
                              missing ? 'text-[#F87171]' : 'text-[#4ADE80]'
                            }
                          >
                            {missing ? 'Missing license' : asset.license}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => studioAudio.playSynthKind(asset.synthKind, 0)}
                        aria-label={`Audition ${asset.id}`}
                        className="h-7 px-2 flex items-center gap-1 rounded border border-[#2C3445] text-[11px] text-[#CBD5E1] hover:border-[#F59E0B] hover:text-[#FBBF24] transition-colors shrink-0"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Play</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'render' && (
          <div className="p-4 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Render & Export Preset
              </h2>
              <p className="text-xs text-[#8B95A7] mt-0.5">
                Configure output geometry, frame rate, and encoder settings.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#CBD5E1]">
                Format Preset
              </div>
              <div className="space-y-1.5">
                {(['short', 'reel', 'long'] as FormatPresetName[]).map((key) => {
                  const preset = FORMAT_PRESETS[key];
                  const active = timeline.format === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        updateYamlKey(/(^\s*format:\s*)[a-z]+/m, `$1${key}`)
                      }
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md border text-left transition-colors ${
                        active
                          ? 'bg-[#1C222F] border-[#F59E0B]/70 text-[#F8FAFC]'
                          : 'bg-[#141821] border-[#232936] text-[#CBD5E1] hover:border-[#323A4B]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">{preset.label}</div>
                        <div className="text-[11px] font-mono text-[#8B95A7]">
                          {preset.aspect} · {preset.width}×{preset.height}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-[#8B95A7]">
                        {preset.loudnessLufs} LUFS
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#CBD5E1]">FPS</div>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0B0D11] border border-[#232936]">
                  {([30, 60] as const).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() =>
                        updateYamlKey(/(^\s*fps:\s*)\d+/m, `$1${fps}`)
                      }
                      className={`py-1.5 text-xs font-mono rounded transition-colors ${
                        timeline.fps === fps
                          ? 'bg-[#F59E0B] text-[#0B0D11] font-semibold'
                          : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                      }`}
                    >
                      {fps}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#CBD5E1]">Codec</div>
                <select
                  aria-label="Video encoder"
                  value={encoder}
                  onChange={(e) =>
                    onEncoderChange(
                      e.target.value as 'libx264' | 'h264_videotoolbox'
                    )
                  }
                  className="w-full h-[38px] rounded-md bg-[#0B0D11] border border-[#232936] px-2 text-xs font-mono text-[#E6E9EF]"
                >
                  <option value="libx264">libx264 CRF 18</option>
                  <option value="h264_videotoolbox">videotoolbox</option>
                </select>
              </div>
            </div>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={onOpenExport}
                className="w-full h-10 flex items-center justify-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors"
              >
                <Film className="w-4 h-4" />
                <span>Render & Export Build</span>
              </button>
              <button
                type="button"
                onClick={onCaptureThumbnail}
                className="w-full h-9 flex items-center justify-center gap-2 rounded-md bg-[#181C25] border border-[#2C3445] text-xs font-medium text-[#E6E9EF] hover:border-[#F59E0B] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Current Frame PNG</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
