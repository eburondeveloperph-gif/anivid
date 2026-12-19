export interface SampleEpisode {
  id: string;
  name: string;
  formatLabel: string;
  summary: string;
  yaml: string;
}

export const SAMPLE_EPISODES: SampleEpisode[] = [
  {
    id: 'sky-blue-short',
    name: 'Why the Sky Is Blue',
    formatLabel: 'Short · 9:16',
    summary: 'Stickman explainer with cues, chart reveal, and quote outro.',
    yaml: `title: Why the sky is blue
format: short
fps: 30
seed: 42
scene_pad_ms: 250
voice:
  engine: kokoro
  id: af_heart
  speed: 1.0
music:
  file: music/lofi-01.mp3
  gain_db: -18
  duck: true
captions:
  style: karaoke-pop
  max_words: 3
  position: lower-third
scenes:
  - id: hook
    template: title
    props:
      title: Why the Sky Is Blue
      subtitle: Rayleigh Scattering in 30s
      kicker: Physics Explained
    narration: "Ever wondered why the sky is blue? [cue:zoom] It starts with sunlight hitting air."
    sfx:
      - at: start
        file: whoosh-01
        gain_db: -3
      - at: "cue:zoom"
        file: pop-02
        gain_db: -2
  - id: rig
    template: stickman-explain
    props:
      title: Short waves bounce first
      pose: point
      callout: "450 nm blue scatters 10x more"
    narration: "Sunlight carries every color at once. [cue:scatter] Blue light has shorter waves, so air molecules scatter it across the whole sky."
    sfx:
      - at: "cue:scatter"
        file: chime-01
        gain_db: -4
  - id: spectrum
    template: chart
    props:
      title: Scattering Intensity
      unit: "x"
      bars:
        - label: Violet
          value: 94
        - label: Blue
          value: 76
        - label: Green
          value: 38
        - label: Red
          value: 12
    narration: "Shorter wavelengths scatter far more strongly. [cue:peak] That makes blue dominate noon skies while red wins at sunset."
    sfx:
      - at: start
        file: click-01
        gain_db: -3
      - at: "cue:peak"
        file: pop-02
        gain_db: -3
  - id: takeaway
    template: quote
    props:
      quote: "The sky is blue because air prefers to bounce short waves."
      author: Lord Rayleigh · 1871
    narration: "Next time you look up, you are seeing scattered sunlight in real time."
    sfx:
      - at: start
        file: chime-01
        gain_db: -5
`,
  },
  {
    id: 'taglish-reel',
    name: 'Taglish Coding Reel',
    formatLabel: 'Reel · 9:16',
    summary: 'Mixed English/Tagalog narration using HTTP voice adapter and bullet reveals.',
    yaml: `title: 3 Habits for Faster Builds
format: reel
fps: 30
seed: 108
scene_pad_ms: 220
voice:
  engine: voicebox
  id: tl_master_clone
  speed: 1.02
  language: taglish
music:
  file: music/ambient-pulse.mp3
  gain_db: -19
  duck: true
captions:
  style: boxed
  max_words: 3
  position: lower-third
scenes:
  - id: intro
    template: title
    props:
      title: Ship Faster Today
      subtitle: Tatlong simple habits sa terminal
      kicker: Dev Reel
    narration: "Stop rebuilding everything from scratch. [cue:hook] May tatlong habits na magpapabilis ng build mo."
    sfx:
      - at: start
        file: whoosh-01
        gain_db: -2
      - at: "cue:hook"
        file: pop-02
        gain_db: -2
  - id: tips
    template: bullets
    props:
      title: Build Pipeline Checklist
      items:
        - Cache TTS by content hash
        - Lock one timeline.json clock
        - Check loudness automatically
    narration: "Una, cache your audio by hash. [cue:two] Pangalawa, let one timeline file drive every frame. [cue:three] At pangatlo, automate your checks bago mag-upload."
    sfx:
      - at: "cue:two"
        file: click-01
        gain_db: -2
      - at: "cue:three"
        file: chime-01
        gain_db: -4
  - id: host
    template: lower-third
    props:
      name: Master E
      role: Local Studio Builder
      topic: Follow for code-first video pipelines
    narration: "Save this reel para ready ka sa next episode build mo."
    sfx:
      - at: start
        file: pop-02
        gain_db: -3
`,
  },
  {
    id: 'long-form-demo',
    name: 'Code-First Movie Studio',
    formatLabel: 'Long · 16:9',
    summary: 'Widescreen long-form layout with classic 2-line captions, Ken Burns art, and chapters.',
    yaml: `title: Building a Code-First Movie Studio
format: long
fps: 30
seed: 7
scene_pad_ms: 300
voice:
  engine: kokoro
  id: am_adam
  speed: 0.98
music:
  file: music/news-bed.mp3
  gain_db: -20
  duck: true
captions:
  style: classic
  max_words: 10
  position: bottom
scenes:
  - id: cold-open
    template: title
    props:
      title: One Script, Zero Manual Keyframes
      subtitle: Inside the narration-driven timeline architecture
      kicker: Episode 01
    narration: "Most video editors ask you to drag clips until they feel right. [cue:shift] A code-first studio flips that around: the narration sets the clock."
    sfx:
      - at: start
        file: whoosh-01
        gain_db: -4
      - at: "cue:shift"
        file: pop-02
        gain_db: -3
  - id: kenburns
    template: image-kenburns
    props:
      title: Single Source of Timing
      caption: timeline.json drives scenes, captions, and FFmpeg
      palette: ocean
    narration: "Every scene is synthesized once and cached by content hash. [cue:lock] Measured word timestamps become the single file read by animation, captions, and sound."
    sfx:
      - at: "cue:lock"
        file: click-01
        gain_db: -2
  - id: architecture
    template: bullets
    props:
      title: Pipeline Stages
      items:
        - Parse YAML with line-numbered errors
        - Synthesize and align scene narration
        - Render deterministic canvas frames
        - Mix, duck, and normalize to -14 LUFS
    narration: "First we validate the script with strict schemas. [cue:b2] Next we extract word timestamps. [cue:b3] Finally, we render silent frames and mux the normalized audio mix."
    sfx:
      - at: "cue:b2"
        file: click-01
        gain_db: -3
      - at: "cue:b3"
        file: chime-01
        gain_db: -4
  - id: close
    template: quote
    props:
      quote: "Rebuilding the same YAML with the same assets must yield identical frames."
      author: Studio Determinism Guarantee
    narration: "No timeline drift, no hand-placed subtitles, and reproducible output every time you build."
    sfx:
      - at: start
        file: riser-01
        gain_db: -6
`,
  },
  {
    id: 'av-sync-test',
    name: 'A/V Sync Calibration',
    formatLabel: 'Test · 9:16',
    summary: 'Fires a white flash frame and 1 kHz beep at the exact same cue timestamp.',
    yaml: `title: A/V Sync Flash and Beep Test
format: short
fps: 30
seed: 1
scene_pad_ms: 0
voice:
  engine: kokoro
  id: af_heart
  speed: 1.0
captions:
  style: karaoke-pop
  max_words: 3
  position: lower-third
scenes:
  - id: sync-check
    template: flash-sync
    props:
      title: Frame-Accurate Sync Test
      subtitle: White flash fires on cue:flash with 1 kHz beep
    narration: "Calibration begins in three, two, one. [cue:flash] Flash! Verify onset matches frame."
    sfx:
      - at: "cue:flash"
        file: beep-1khz
        gain_db: 0
`,
  },
];

export interface RoadmapTask {
  id: string;
  text: string;
  done: boolean;
}

export interface RoadmapPhase {
  id: string;
  phase: string;
  title: string;
  size: string;
  acceptCriteria: string;
  tasks: RoadmapTask[];
}

export const INITIAL_ROADMAP: RoadmapPhase[] = [
  {
    id: 'phase-0',
    phase: 'Phase 0',
    title: 'Fork and baseline',
    size: 'S · ~1 day',
    acceptCriteria: 'All upstream tests pass, ffprobe reads spike MP4 as valid, render fps recorded.',
    tasks: [
      { id: 'p0-1', text: 'Fork motion-canvas/motion-canvas (working name studio), keep MIT LICENSE', done: true },
      { id: 'p0-2', text: 'Pin Node version, run npm ci, build packages, run core/2d/e2e tests', done: false },
      { id: 'p0-3', text: 'Spike: render packages/template headless with Playwright + Chromium', done: false },
      { id: 'p0-4', text: 'Measure render fps at 1080×1920 and 1920×1080 on Apple Silicon', done: false },
    ],
  },
  {
    id: 'phase-1',
    phase: 'Phase 1',
    title: 'Audio and timing spike',
    size: 'M · 2–4 days',
    acceptCriteria: 'Kokoro timings within ±33 ms and whisper.cpp alignment within 80 ms median.',
    tasks: [
      { id: 'p1-1', text: 'Kokoro provider: synthesize one scene and pull word timestamps', done: false },
      { id: 'p1-2', text: 'whisper.cpp alignment: DTW token timestamps matched back to script', done: false },
      { id: 'p1-3', text: 'Test Filipino/Taglish through HTTP adapter (Voicebox/ZONOS/FinalVoice)', done: false },
      { id: 'p1-4', text: 'Hand-label word onsets on 3 clips and measure alignment error', done: false },
    ],
  },
  {
    id: 'phase-2',
    phase: 'Phase 2',
    title: 'Schema and timeline',
    size: 'M · 2–4 days',
    acceptCriteria: 'Golden-file tests pass for 3 samples; second run hits cache with 0 TTS calls.',
    tasks: [
      { id: 'p2-1', text: 'studio-schema: Zod schemas with line-numbered YAML errors', done: true },
      { id: 'p2-2', text: 'Cue parser for [cue:name] markers + SFX anchor resolver', done: true },
      { id: 'p2-3', text: 'Timeline builder: scene WAVs → narration track → absolute times', done: true },
      { id: 'p2-4', text: 'TTS content-hash cache + CLI commands studio tts / studio align', done: false },
    ],
  },
  {
    id: 'phase-3',
    phase: 'Phase 3',
    title: 'Animation layer',
    size: 'L · 1–2 weeks',
    acceptCriteria: 'Frame snapshots match at fixed timestamps; .ass plays in mpv with karaoke timing.',
    tasks: [
      { id: 'p3-1', text: 'useTimeline(), waitForWord(), and waitForCue() scene-local helpers', done: false },
      { id: 'p3-2', text: 'KaraokeCaption: paging, 3 presets, safe zones, document.fonts.ready', done: true },
      { id: 'p3-3', text: 'Scene templates: title, bullets, image-kenburns, quote, lower-third, stickman-explain', done: true },
      { id: 'p3-4', text: '.srt and .ass writers from the exact same page list as burned-in captions', done: true },
    ],
  },
  {
    id: 'phase-4',
    phase: 'Phase 4',
    title: 'Render, mix, mux: first short',
    size: 'M · 2–4 days',
    acceptCriteria: '60 s short builds in under 5 min, measures −14 ±1 LUFS, passes A/V sync test.',
    tasks: [
      { id: 'p4-1', text: 'studio-render: headless hook, silent video, explicit libx264 flags', done: false },
      { id: 'p4-2', text: 'studio-audio mix graph: sidechain ducking, adelay SFX, two-pass loudnorm', done: true },
      { id: 'p4-3', text: 'Mux step and thumbnail export', done: true },
      { id: 'p4-4', text: 'studio build & studio check reports loudness, duration, sync, coverage', done: true },
    ],
  },
  {
    id: 'phase-5',
    phase: 'Phase 5',
    title: 'Editor UI',
    size: 'M · 2–4 days',
    acceptCriteria: 'Editing one line of narration updates preview in under 10 s for a 60 s short.',
    tasks: [
      { id: 'p5-1', text: 'Sidebar tabs: Script, Voice, Captions, SFX, Render queue', done: true },
      { id: 'p5-2', text: 'Hot reload: saving episode.yaml regenerates only changed scenes', done: true },
      { id: 'p5-3', text: 'Waveform plus word and cue markers on the timeline', done: true },
    ],
  },
  {
    id: 'phase-6',
    phase: 'Phase 6',
    title: 'Long form',
    size: 'L · 1–2 weeks',
    acceptCriteria: '10-minute 1080p render finishes without crashing; zero visible/audible seams.',
    tasks: [
      { id: 'p6-1', text: 'Parallel segment rendering split at scene boundaries + concat demuxer', done: false },
      { id: 'p6-2', text: 'Two-line classic captions and YouTube chapter markers block', done: true },
      { id: 'p6-3', text: 'Memory check on a 10-minute render', done: false },
    ],
  },
  {
    id: 'phase-7',
    phase: 'Phase 7',
    title: 'Hardening',
    size: 'M · 2–4 days',
    acceptCriteria: 'Clean clone + studio doctor + studio build succeeds on a second Mac.',
    tasks: [
      { id: 'p7-1', text: 'studio doctor: checks FFmpeg, whisper.cpp, Kokoro, fonts, manifests', done: false },
      { id: 'p7-2', text: 'License gate for SFX, music, and voices', done: true },
      { id: 'p7-3', text: 'Optional studio draft "topic" via local Ollama (text only)', done: false },
      { id: 'p7-4', text: 'Docs and three sample episodes (short, reel, long)', done: true },
    ],
  },
];
