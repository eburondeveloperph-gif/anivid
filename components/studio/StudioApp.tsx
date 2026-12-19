'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { parseEpisodeYaml, type EpisodeSpec, type TimelineData } from '@/lib/studio/schema';
import { buildTimeline } from '@/lib/studio/timeline';
import { buildCaptionPages } from '@/lib/studio/captions';
import { INITIAL_ROADMAP, SAMPLE_EPISODES, type RoadmapPhase } from '@/lib/studio/samples';
import { renderStudioFrame, verifyFrameDeterminism } from '@/lib/studio/renderer';
import { studioAudio } from '@/lib/studio/audio-engine';
import { StagePreview } from './StagePreview';
import { TimelineDock } from './TimelineDock';
import { SidebarPanels, type SidebarTab } from './SidebarPanels';
import { SubtitlesView } from './SubtitlesView';
import { MixView } from './MixView';
import { CloudDriveView } from './CloudDriveView';
import { ChecksView } from './ChecksView';
import { RoadmapView } from './RoadmapView';
import { ExportModal } from './ExportModal';

type AppView = 'studio' | 'subtitles' | 'mix' | 'cloud' | 'checks' | 'roadmap';

const STORAGE_KEYS = {
  yaml: 'mc-studio-yaml-v1',
  sampleId: 'mc-studio-sample-v1',
  roadmap: 'mc-studio-roadmap-v1',
  decisions: 'mc-studio-decisions-v1',
  cache: 'mc-studio-cache-v1',
};

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'subtitles', label: 'Subtitles' },
  { id: 'mix', label: 'Mix & SFX' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'checks', label: 'Checks' },
  { id: 'roadmap', label: 'Roadmap' },
];

export function StudioApp() {
  const [view, setView] = useState<AppView>('studio');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('script');
  const [activeSampleId, setActiveSampleId] = useState(SAMPLE_EPISODES[0].id);
  const [yamlText, setYamlText] = useState(SAMPLE_EPISODES[0].yaml);
  const [lastValidSpec, setLastValidSpec] = useState<EpisodeSpec>(() => {
    const parsed = parseEpisodeYaml(SAMPLE_EPISODES[0].yaml);
    return parsed.spec!;
  });
  const [cacheHashes, setCacheHashes] = useState<Set<string>>(() => new Set());
  const [encoder, setEncoder] = useState<'libx264' | 'h264_videotoolbox'>('libx264');
  const [currentTime, setCurrentTime] = useState(0.65);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [determinismResult, setDeterminismResult] = useState<{
    matched: boolean;
    hashA: string;
    hashB: string;
  } | null>(null);
  const [roadmap, setRoadmap] = useState<RoadmapPhase[]>(INITIAL_ROADMAP);
  const [decisions, setDecisions] = useState({
    voiceServer: 'Voicebox',
    stickmanSource: 'Rebuild as Motion Canvas nodes',
    githubOrg: '',
  });
  const [hydrated, setHydrated] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playStartRef = useRef<{ wallMs: number; offsetSec: number } | null>(null);
  const lastFrameTimeRef = useRef(0);
  const firedSfxRef = useRef<Set<string>>(new Set());
  const spokenSceneRef = useRef<string | null>(null);

  // Hydrate persisted state from localStorage after mount to avoid hydration mismatch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedYaml = localStorage.getItem(STORAGE_KEYS.yaml);
        const savedSample = localStorage.getItem(STORAGE_KEYS.sampleId);
        const savedRoadmap = localStorage.getItem(STORAGE_KEYS.roadmap);
        const savedDecisions = localStorage.getItem(STORAGE_KEYS.decisions);
        const savedCache = localStorage.getItem(STORAGE_KEYS.cache);

        if (savedYaml) {
          setYamlText(savedYaml);
          const parsed = parseEpisodeYaml(savedYaml);
          if (parsed.spec) setLastValidSpec(parsed.spec);
        }
        if (savedSample) setActiveSampleId(savedSample);
        if (savedRoadmap) {
          const parsedRoadmap = JSON.parse(savedRoadmap) as RoadmapPhase[];
          if (Array.isArray(parsedRoadmap) && parsedRoadmap.length > 0) {
            setRoadmap(parsedRoadmap);
          }
        }
        if (savedDecisions) {
          const parsedDec = JSON.parse(savedDecisions) as typeof decisions;
          setDecisions((prev) => ({ ...prev, ...parsedDec }));
        }
        if (savedCache) {
          const arr = JSON.parse(savedCache) as string[];
          if (Array.isArray(arr)) setCacheHashes(new Set(arr));
        }
      } catch {
        // Ignore storage access errors
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist user edits
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.yaml, yamlText);
      localStorage.setItem(STORAGE_KEYS.sampleId, activeSampleId);
      localStorage.setItem(STORAGE_KEYS.roadmap, JSON.stringify(roadmap));
      localStorage.setItem(STORAGE_KEYS.decisions, JSON.stringify(decisions));
      localStorage.setItem(STORAGE_KEYS.cache, JSON.stringify(Array.from(cacheHashes)));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, yamlText, activeSampleId, roadmap, decisions, cacheHashes]);

  const { spec: liveSpec, diagnostics } = useMemo(
    () => parseEpisodeYaml(yamlText),
    [yamlText]
  );

  const activeSpec = liveSpec ?? lastValidSpec;

  const updateYaml = useCallback((next: string) => {
    setYamlText(next);
    const parsed = parseEpisodeYaml(next);
    if (parsed.spec) setLastValidSpec(parsed.spec);
  }, []);

  const timeline = useMemo(
    () => buildTimeline(activeSpec, cacheHashes, '2026-12-19T00:00:00.000Z'),
    [activeSpec, cacheHashes]
  );

  const pages = useMemo(() => buildCaptionPages(timeline), [timeline]);

  const displayTime = Math.min(currentTime, Math.max(0, timeline.duration));

  // Expose deterministic headless render hook consumed by packages/studio-render CLI
  const timelineRef = useRef<TimelineData>(timeline);
  const pagesRef = useRef(pages);
  useEffect(() => {
    timelineRef.current = timeline;
    pagesRef.current = pages;
  }, [timeline, pages]);

  useEffect(() => {
    let activeTimeline: TimelineData = timelineRef.current;
    let activePages = pagesRef.current;
    const offscreen = document.createElement('canvas');

    const ensureSize = (tl: TimelineData) => {
      if (offscreen.width !== tl.width || offscreen.height !== tl.height) {
        offscreen.width = tl.width;
        offscreen.height = tl.height;
      }
      return offscreen.getContext('2d', { willReadFrequently: true });
    };

    (window as unknown as { __studio?: unknown }).__studio = {
      async setTimeline(next: TimelineData) {
        activeTimeline = next;
        activePages = buildCaptionPages(next);
        await document.fonts.ready;
      },
      getMetadata() {
        const tl = activeTimeline ?? timelineRef.current;
        return {
          width: tl.width,
          height: tl.height,
          fps: tl.fps,
          frameCount: tl.frameCount,
          duration: tl.duration,
        };
      },
      renderFrameRgba(frameIndex: number) {
        const tl = activeTimeline ?? timelineRef.current;
        const pg = activePages ?? pagesRef.current;
        const ctx = ensureSize(tl);
        if (!ctx) return new Uint8ClampedArray(0);
        const timeSec = tl.fps > 0 ? frameIndex / tl.fps : 0;
        renderStudioFrame(ctx, tl, timeSec, { pages: pg });
        return ctx.getImageData(0, 0, tl.width, tl.height).data;
      },
      captureThumbnailDataUrl(timeSec: number) {
        const tl = activeTimeline ?? timelineRef.current;
        const pg = activePages ?? pagesRef.current;
        const ctx = ensureSize(tl);
        if (!ctx) return '';
        renderStudioFrame(ctx, tl, timeSec, { pages: pg });
        return offscreen.toDataURL('image/png');
      },
    };

    return () => {
      delete (window as unknown as { __studio?: unknown }).__studio;
    };
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(timeline.duration, time));
      setCurrentTime(clamped);
      lastFrameTimeRef.current = clamped;
      firedSfxRef.current.clear();
      spokenSceneRef.current = null;
      if (isPlaying) {
        playStartRef.current = { wallMs: performance.now(), offsetSec: clamped };
        studioAudio.stopSpeech();
      }
    },
    [timeline.duration, isPlaying]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) {
        const startOffset =
          currentTime >= timeline.duration - 0.08 ? 0 : currentTime;
        setCurrentTime(startOffset);
        lastFrameTimeRef.current = startOffset;
        firedSfxRef.current.clear();
        spokenSceneRef.current = null;
        playStartRef.current = {
          wallMs: performance.now(),
          offsetSec: startOffset,
        };
        if (audioEnabled) {
          studioAudio.ensureContext();
          studioAudio.startMusicBed(timeline.music, false);
        }
      } else {
        playStartRef.current = null;
        studioAudio.stopMusicBed();
        studioAudio.stopSpeech();
      }
      return next;
    });
  }, [audioEnabled, currentTime, timeline.duration, timeline.music]);

  // Playback loop synchronized to timeline.json float timestamps
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = (now: number) => {
      const start = playStartRef.current;
      if (!start) return;
      const elapsed = (now - start.wallMs) / 1000;
      const nextTime = start.offsetSec + elapsed;

      if (nextTime >= timeline.duration) {
        setCurrentTime(timeline.duration);
        setIsPlaying(false);
        playStartRef.current = null;
        studioAudio.stopMusicBed();
        studioAudio.stopSpeech();
        return;
      }

      // Fire SFX triggers when crossing their exact timestamp
      if (audioEnabled) {
        for (const sfx of timeline.sfx) {
          if (
            !firedSfxRef.current.has(sfx.id) &&
            lastFrameTimeRef.current <= sfx.time &&
            nextTime >= sfx.time
          ) {
            firedSfxRef.current.add(sfx.id);
            studioAudio.playSfxByRef(sfx.file, sfx.gainDb);
          }
        }

        // Duck music smoothly when a word is active
        const speaking = timeline.words.some(
          (w) => nextTime >= w.start && nextTime <= w.end
        );
        studioAudio.updateMusicDuck(timeline.music, speaking);

        // Speak scene narration once when entering a scene (except calibration beep test)
        const scene = timeline.scenes.find(
          (s) => nextTime >= s.start && nextTime < s.end
        );
        if (
          scene &&
          scene.template !== 'flash-sync' &&
          spokenSceneRef.current !== scene.id
        ) {
          spokenSceneRef.current = scene.id;
          studioAudio.speakLine(scene.narrationClean, scene.voice.speed);
        }
      }

      lastFrameTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, audioEnabled, timeline]);

  // Spacebar shortcut for play/pause & Escape to close modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && exportOpen) {
        setExportOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (e.code === 'Space' && view === 'studio') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen, handleTogglePlay, view]);

  const handleSelectSample = useCallback((sampleId: string) => {
    const found = SAMPLE_EPISODES.find((s) => s.id === sampleId);
    if (!found) return;
    setIsPlaying(false);
    studioAudio.stopMusicBed();
    studioAudio.stopSpeech();
    setActiveSampleId(found.id);
    updateYaml(found.yaml);
    setCurrentTime(0);
    setDeterminismResult(null);
  }, [updateYaml]);

  const handleDownload = useCallback(
    (filename: string, content: string, mime: string) => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    },
    []
  );

  const handleCaptureThumbnail = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'thumbnail.png';
    a.click();
  }, []);

  const handleRunDeterminism = useCallback(() => {
    const result = verifyFrameDeterminism(timeline, Math.min(1.5, timeline.duration * 0.4));
    setDeterminismResult(result);
  }, [timeline]);

  const handleToggleRoadmapTask = useCallback((phaseId: string, taskId: string) => {
    setRoadmap((prev) =>
      prev.map((phase) =>
        phase.id !== phaseId
          ? phase
          : {
              ...phase,
              tasks: phase.tasks.map((task) =>
                task.id === taskId ? { ...task, done: !task.done } : task
              ),
            }
      )
    );
  }, []);

  return (
    <div
      className="flex flex-col min-h-screen lg:h-screen bg-[#0B0D11] text-[#E6E9EF] overflow-x-hidden lg:overflow-hidden"
      data-app-view={view}
    >
      {/* Top Bar Contract: exactly 3 zones (Wordmark — 5 nav links — 1 primary action) */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 border-b border-[#232936] bg-[#0F1218]">
        <button
          type="button"
          onClick={() => setView('studio')}
          className="text-base font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] rounded"
        >
          Motion Studio
        </button>

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar"
        >
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`relative py-1 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] rounded ${
                  active
                    ? 'text-[#F8FAFC]'
                    : 'text-[#8B95A7] hover:text-[#E6E9EF]'
                }`}
              >
                {item.label}
                {active && (
                  <motion.span
                    layoutId="nav-underline"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-[#F59E0B]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="h-9 px-3.5 flex items-center gap-2 rounded-md bg-[#F59E0B] text-[#0B0D11] text-xs font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A]"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Export Build</span>
          <span className="sm:hidden">Export</span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {view === 'studio' && (
            <motion.div
              key="studio"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 min-h-0 flex flex-col"
            >
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[430px_1fr] xl:grid-cols-[470px_1fr]">
                <SidebarPanels
                  activeTab={sidebarTab}
                  onTabChange={setSidebarTab}
                  yamlText={yamlText}
                  onYamlChange={updateYaml}
                  activeSampleId={activeSampleId}
                  onSelectSample={handleSelectSample}
                  diagnostics={diagnostics}
                  timeline={timeline}
                  onSeek={handleSeek}
                  onRegenerateScene={(hash) => {
                    setCacheHashes((prev) => {
                      const next = new Set(prev);
                      if (next.has(hash)) next.delete(hash);
                      else next.add(hash);
                      return next;
                    });
                  }}
                  onRebuildAllTts={() => {
                    setCacheHashes(new Set(timeline.scenes.map((s) => s.contentHash)));
                  }}
                  onPatchYaml={(updater) => updateYaml(updater(yamlText))}
                  encoder={encoder}
                  onEncoderChange={setEncoder}
                  onOpenExport={() => setExportOpen(true)}
                  onCaptureThumbnail={handleCaptureThumbnail}
                />

                <StagePreview
                  timeline={timeline}
                  pages={pages}
                  currentTime={displayTime}
                  isPlaying={isPlaying}
                  showSafeZone={showSafeZone}
                  audioEnabled={audioEnabled}
                  canvasRef={canvasRef}
                  onTogglePlay={handleTogglePlay}
                  onSeek={handleSeek}
                  onToggleSafeZone={() => setShowSafeZone((v) => !v)}
                  onToggleAudio={() =>
                    setAudioEnabled((prev) => {
                      if (prev) {
                        studioAudio.stopMusicBed();
                        studioAudio.stopSpeech();
                      }
                      return !prev;
                    })
                  }
                />
              </div>

              <TimelineDock
                timeline={timeline}
                pages={pages}
                currentTime={displayTime}
                onSeek={handleSeek}
              />
            </motion.div>
          )}

          {view === 'subtitles' && (
            <motion.div
              key="subtitles"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 overflow-y-auto"
            >
              <SubtitlesView
                timeline={timeline}
                pages={pages}
                onSeekToStudio={(t) => {
                  setView('studio');
                  handleSeek(t);
                }}
                onDownload={handleDownload}
              />
            </motion.div>
          )}

          {view === 'mix' && (
            <motion.div
              key="mix"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 overflow-y-auto"
            >
              <MixView
                timeline={timeline}
                encoder={encoder}
                onDownload={handleDownload}
              />
            </motion.div>
          )}

          {view === 'cloud' && (
            <motion.div
              key="cloud"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 overflow-y-auto"
            >
              <CloudDriveView
                yamlText={yamlText}
                timeline={timeline}
                pages={pages}
                roadmap={roadmap}
                decisions={decisions}
                onLoadYaml={(nextYaml) => {
                  setIsPlaying(false);
                  studioAudio.stopMusicBed();
                  studioAudio.stopSpeech();
                  updateYaml(nextYaml);
                  setCurrentTime(0.65);
                  setDeterminismResult(null);
                  setView('studio');
                }}
                onApplyCloudRoadmap={(payload) => {
                  const doneSet = new Set(payload.completedTaskIds);
                  setRoadmap((prev) =>
                    prev.map((phase) => ({
                      ...phase,
                      tasks: phase.tasks.map((task) => ({
                        ...task,
                        done: doneSet.has(task.id),
                      })),
                    }))
                  );
                  setDecisions({
                    voiceServer: payload.voiceServer,
                    stickmanSource: payload.stickmanSource,
                    githubOrg: payload.githubOrg,
                  });
                }}
              />
            </motion.div>
          )}

          {view === 'checks' && (
            <motion.div
              key="checks"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 overflow-y-auto"
            >
              <ChecksView
                timeline={timeline}
                determinismResult={determinismResult}
                onRunDeterminism={handleRunDeterminism}
                onLoadSyncTest={() => {
                  handleSelectSample('av-sync-test');
                  setView('studio');
                }}
              />
            </motion.div>
          )}

          {view === 'roadmap' && (
            <motion.div
              key="roadmap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex-1 overflow-y-auto"
            >
              <RoadmapView
                phases={roadmap}
                onToggleTask={handleToggleRoadmapTask}
                decisions={decisions}
                onUpdateDecisions={(patch) =>
                  setDecisions((prev) => ({ ...prev, ...patch }))
                }
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        yamlText={yamlText}
        timeline={timeline}
        pages={pages}
        encoder={encoder}
        onDownload={handleDownload}
        onCaptureThumbnail={handleCaptureThumbnail}
      />
    </div>
  );
}
