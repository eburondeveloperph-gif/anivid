import { FORMAT_PRESETS, type TimelineData, type TimelineScene, type TimelineWord } from './schema';
import { buildCaptionPages, getActivePageAtTime, type CaptionPage } from './captions';
import { createSeededRandom, hashContent } from './timeline';

const SANS_FONT = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function getSceneAtTime(
  timeline: TimelineData,
  time: number
): { scene: TimelineScene; localTime: number } {
  const clamped = Math.max(0, Math.min(timeline.duration, time));
  for (let i = 0; i < timeline.scenes.length; i++) {
    const s = timeline.scenes[i];
    const nextStart =
      i < timeline.scenes.length - 1 ? timeline.scenes[i + 1].start : timeline.duration + 1;
    if (clamped >= s.start && clamped < nextStart) {
      return { scene: s, localTime: Math.max(0, Math.min(s.duration, clamped - s.start)) };
    }
  }
  const last = timeline.scenes[timeline.scenes.length - 1];
  return { scene: last, localTime: Math.max(0, last.duration) };
}

function getActiveWordInScene(
  words: TimelineWord[],
  globalTime: number
): TimelineWord | null {
  for (const w of words) {
    if (globalTime >= w.start && globalTime <= w.end) return w;
  }
  return null;
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  localTime: number,
  accentHue: 'amber' | 'sky' | 'emerald' = 'amber'
) {
  const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  grad.addColorStop(0, '#101520');
  grad.addColorStop(0.55, '#0B0E15');
  grad.addColorStop(1, '#07090E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle ambient key light
  const glow = ctx.createRadialGradient(
    w * 0.5,
    h * 0.36,
    w * 0.04,
    w * 0.5,
    h * 0.36,
    Math.max(w, h) * 0.6
  );
  const tint =
    accentHue === 'sky'
      ? 'rgba(56, 189, 248, 0.14)'
      : accentHue === 'emerald'
        ? 'rgba(52, 211, 153, 0.11)'
        : 'rgba(245, 158, 11, 0.11)';
  glow.addColorStop(0, tint);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Crisp subtle motion-canvas dot/grid matrix
  const step = Math.round(Math.min(w, h) / 14);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  // Seeded drifting dust/bokeh dots (deterministic)
  const rand = createSeededRandom(seed);
  for (let i = 0; i < 18; i++) {
    const bx = rand() * w;
    const by = rand() * h;
    const r = 2 + rand() * 4.5;
    const speed = 8 + rand() * 14;
    const alpha = 0.07 + rand() * 0.14;
    const y = (by - localTime * speed + h * 10) % h;
    const x = bx + Math.sin(localTime * 0.7 + i) * 14;
    ctx.fillStyle =
      i % 4 === 0
        ? `rgba(245, 158, 11, ${alpha})`
        : `rgba(226, 232, 240, ${alpha * 0.8})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTitleScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'sky');

  const cueHit = scene.cues[0] && localTime >= scene.cues[0].localTime;
  const zoomPulse = cueHit
    ? 1 + 0.03 * easeOutCubic((localTime - scene.cues[0].localTime) / 0.35)
    : 1;

  ctx.save();
  ctx.translate(w / 2, h * (isVertical ? 0.39 : 0.43));
  ctx.scale(zoomPulse, zoomPulse);

  const kicker = String(scene.props.kicker ?? 'Episode');
  const title = String(scene.props.title ?? 'Motion Canvas Studio');
  const subtitle = String(scene.props.subtitle ?? '');

  // Subtle decorative ring behind title
  const ringT = 0.72 + 0.28 * easeOutCubic(localTime / 0.65);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.26)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, Math.min(w, h) * 0.31 * ringT, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, 0.55 + localTime * 1.1));
  ctx.stroke();

  // Kicker
  const kIn = 0.85 + 0.15 * easeOutCubic(localTime / 0.35);
  ctx.globalAlpha = kIn;
  ctx.fillStyle = '#F59E0B';
  ctx.font = `600 ${isVertical ? 34 : 26}px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(kicker.toUpperCase(), 0, -Math.min(w, h) * (isVertical ? 0.2 : 0.16) + (1 - kIn) * 28);

  // Title
  const tIn = easeOutBack(Math.min(1, 0.35 + localTime / 0.5));
  ctx.globalAlpha = 0.92 + 0.08 * Math.min(1, localTime / 0.25);
  const titleSize = isVertical ? 96 : 86;
  ctx.font = `700 ${titleSize}px ${SANS_FONT}`;
  ctx.fillStyle = '#F8FAFC';
  const maxW = w * 0.82;
  const lines = wrapText(ctx, title, maxW);
  const lineH = titleSize * 1.12;
  const startY = -((lines.length - 1) * lineH) / 2 + (1 - Math.min(1, tIn)) * 22;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, 0, startY + idx * lineH);
  });

  // Amber rule wipe
  const ruleT = 0.65 + 0.35 * easeOutCubic(localTime / 0.45);
  const ruleY = startY + (lines.length - 1) * lineH + titleSize * 0.72 + 12;
  const ruleW = Math.min(w * 0.26, 260) * ruleT;
  ctx.fillStyle = '#F59E0B';
  roundRectPath(ctx, -ruleW / 2, ruleY, ruleW, 8, 4);
  ctx.fill();

  // Subtitle
  if (subtitle) {
    const sIn = 0.78 + 0.22 * easeOutCubic(localTime / 0.4);
    ctx.globalAlpha = sIn;
    ctx.font = `500 ${isVertical ? 40 : 34}px ${SANS_FONT}`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(subtitle, 0, ruleY + 64 + (1 - sIn) * 18);
  }

  ctx.restore();
}

function drawStickmanScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number,
  isSpeaking: boolean
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'sky');

  const cue = scene.cues[0];
  const cueActive = cue ? localTime >= cue.localTime : localTime > scene.duration * 0.45;
  const cueProgress = cue
    ? Math.max(0, Math.min(1, (localTime - cue.localTime) / 0.45))
    : Math.max(0, Math.min(1, (localTime - scene.duration * 0.45) / 0.45));

  // Header label
  const title = String(scene.props.title ?? 'Explainer Rig');
  const titleIn = easeOutCubic(localTime / 0.4);
  ctx.save();
  ctx.globalAlpha = titleIn;
  ctx.font = `700 ${isVertical ? 58 : 52}px ${SANS_FONT}`;
  ctx.fillStyle = '#F1F5F9';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h * (isVertical ? 0.16 : 0.16));
  ctx.restore();

  // Floor stage line
  const floorY = h * (isVertical ? 0.59 : 0.69);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, floorY);
  ctx.lineTo(w * 0.88, floorY);
  ctx.stroke();

  // Articulated Stickman Rig
  const rigX = w * (isVertical ? 0.34 : 0.34);
  const scale = isVertical ? 1.15 : 0.92;
  const bob = Math.sin(localTime * (isSpeaking ? 9 : 2.5)) * (isSpeaking ? 7 : 3);
  const headR = 54 * scale;
  const shoulderY = floorY - 220 * scale + bob;
  const hipY = floorY - 110 * scale + bob * 0.4;
  const headY = shoulderY - headR - 14 * scale;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 14 * scale;

  // Legs
  ctx.beginPath();
  ctx.moveTo(rigX, hipY);
  ctx.lineTo(rigX - 42 * scale, floorY - 6 * scale);
  ctx.moveTo(rigX, hipY);
  ctx.lineTo(rigX + 46 * scale, floorY - 6 * scale);
  ctx.stroke();

  // Spine
  ctx.beginPath();
  ctx.moveTo(rigX, shoulderY);
  ctx.lineTo(rigX, hipY);
  ctx.stroke();

  // Arms (right arm raises and points when cue fires)
  const wave = Math.sin(localTime * 5) * 14 * scale;
  const pointLift = easeOutBack(cueProgress);
  const rElbowX = rigX + 58 * scale;
  const rElbowY = shoulderY + (28 - pointLift * 46) * scale;
  const rHandX = rigX + (112 + pointLift * 26) * scale;
  const rHandY = shoulderY + (10 - pointLift * 92) * scale + (cueActive ? wave * 0.4 : 0);

  ctx.beginPath();
  ctx.moveTo(rigX, shoulderY + 12 * scale);
  ctx.lineTo(rigX - 54 * scale, shoulderY + 58 * scale);
  ctx.lineTo(rigX - 38 * scale, shoulderY + 114 * scale + wave * 0.2);
  ctx.stroke();

  ctx.strokeStyle = cueActive ? '#F59E0B' : '#F8FAFC';
  ctx.beginPath();
  ctx.moveTo(rigX, shoulderY + 12 * scale);
  ctx.lineTo(rElbowX, rElbowY);
  ctx.lineTo(rHandX, rHandY);
  ctx.stroke();

  // Head
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 11 * scale;
  ctx.beginPath();
  ctx.arc(rigX, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Blinking eyes
  const isBlinking = Math.floor(localTime * 10) % 27 === 0;
  ctx.fillStyle = '#F8FAFC';
  if (isBlinking) {
    ctx.fillRect(rigX - 20 * scale, headY - 8 * scale, 12 * scale, 3 * scale);
    ctx.fillRect(rigX + 10 * scale, headY - 8 * scale, 12 * scale, 3 * scale);
  } else {
    ctx.beginPath();
    ctx.arc(rigX - 14 * scale, headY - 8 * scale, 6 * scale, 0, Math.PI * 2);
    ctx.arc(rigX + 16 * scale, headY - 8 * scale, 6 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Speaking mouth synced to narration active word
  const mouthOpen = isSpeaking ? 6 + Math.abs(Math.sin(localTime * 22)) * 10 : 2;
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 5 * scale;
  ctx.beginPath();
  ctx.ellipse(
    rigX + 2 * scale,
    headY + 18 * scale,
    14 * scale,
    mouthOpen * scale,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();
  ctx.restore();

  // Optical prism / scattering diagram radiating on right side
  const diagramX = w * (isVertical ? 0.69 : 0.67);
  const diagramY = h * (isVertical ? 0.39 : 0.44);
  const sunR = (isVertical ? 48 : 54);

  // Incoming white light beam
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(diagramX - 190, diagramY - 65);
  ctx.lineTo(diagramX, diagramY);
  ctx.stroke();

  // Molecule node
  ctx.fillStyle = cueActive ? '#38BDF8' : '#334155';
  ctx.beginPath();
  ctx.arc(diagramX, diagramY, sunR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Scattered blue wave arcs triggered by cue
  const rayT = easeOutCubic(cueProgress);
  if (rayT > 0.02) {
    const angles = [-2.2, -1.5, -0.7, 0.25, 1.0, 1.9, 2.7];
    angles.forEach((ang, idx) => {
      const len = (95 + (idx % 3) * 35) * rayT;
      ctx.strokeStyle = idx % 2 === 0 ? '#38BDF8' : '#60A5FA';
      ctx.lineWidth = idx % 2 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(
        diagramX + Math.cos(ang) * (sunR + 12),
        diagramY + Math.sin(ang) * (sunR + 12)
      );
      ctx.lineTo(
        diagramX + Math.cos(ang) * (sunR + 12 + len),
        diagramY + Math.sin(ang) * (sunR + 12 + len)
      );
      ctx.stroke();
    });
  }

  // Callout label
  const callout = String(scene.props.callout ?? 'Rayleigh scattering');
  const boxW = isVertical ? 410 : 440;
  const boxH = 88;
  const boxX = diagramX - boxW / 2;
  const boxY = diagramY + (isVertical ? 148 : 138);
  ctx.save();
  ctx.globalAlpha = 0.58 + cueProgress * 0.42;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeStyle = cueActive ? '#F59E0B' : '#334155';
  ctx.lineWidth = 3;
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `600 ${isVertical ? 28 : 26}px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(callout, diagramX, boxY + boxH / 2);
  ctx.restore();
}

function drawChartScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'amber');

  const title = String(scene.props.title ?? 'Metrics Comparison');
  const unit = String(scene.props.unit ?? '');
  const rawBars = Array.isArray(scene.props.bars) ? scene.props.bars : [];
  const bars = rawBars.length
    ? rawBars.map((b) => {
        const rec = b as Record<string, unknown>;
        return { label: String(rec.label ?? ''), value: Number(rec.value ?? 0) };
      })
    : [
        { label: 'Violet', value: 94 },
        { label: 'Blue', value: 76 },
        { label: 'Green', value: 38 },
        { label: 'Red', value: 12 },
      ];

  const maxVal = Math.max(1, ...bars.map((b) => b.value));
  const titleIn = easeOutCubic(localTime / 0.35);

  ctx.save();
  ctx.globalAlpha = titleIn;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${isVertical ? 60 : 54}px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h * (isVertical ? 0.17 : 0.17));
  ctx.restore();

  const chartLeft = w * (isVertical ? 0.12 : 0.16);
  const chartRight = w * (isVertical ? 0.88 : 0.84);
  const chartTop = h * (isVertical ? 0.28 : 0.3);
  const chartBottom = h * (isVertical ? 0.58 : 0.72);
  const chartW = chartRight - chartLeft;
  const chartH = chartBottom - chartTop;

  // Baseline grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const gy = chartTop + (chartH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(chartLeft, gy);
    ctx.lineTo(chartRight, gy);
    ctx.stroke();
  }

  const slotW = chartW / bars.length;
  const barW = slotW * 0.56;
  const colors = ['#60A5FA', '#38BDF8', '#34D399', '#F59E0B'];

  bars.forEach((bar, i) => {
    const stagger = easeOutBack((localTime - 0.12 - i * 0.12) / 0.65);
    const valRatio = (bar.value / maxVal) * Math.max(0, stagger);
    const bh = Math.max(4, chartH * valRatio);
    const bx = chartLeft + slotW * i + (slotW - barW) / 2;
    const by = chartBottom - bh;

    ctx.fillStyle = i === 1 ? '#F59E0B' : colors[i % colors.length];
    roundRectPath(ctx, bx, by, barW, bh, 12);
    ctx.fill();

    // Numeric value
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `600 ${isVertical ? 32 : 28}px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `${Math.round(bar.value * Math.min(1, Math.max(0, stagger)))}${unit}`,
      bx + barW / 2,
      by - 20
    );

    // Axis label
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 ${isVertical ? 30 : 26}px ${SANS_FONT}`;
    ctx.fillText(bar.label, bx + barW / 2, chartBottom + 42);
  });
}

function drawBulletsScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'emerald');

  const title = String(scene.props.title ?? 'Key Takeaways');
  const items = Array.isArray(scene.props.items)
    ? scene.props.items.map((x) => String(x))
    : ['Cache audio by hash', 'Lock single timeline clock', 'Normalize to -14 LUFS'];

  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${isVertical ? 60 : 54}px ${SANS_FONT}`;
  ctx.textAlign = 'left';
  const padX = w * (isVertical ? 0.1 : 0.13);
  ctx.fillText(title, padX, h * (isVertical ? 0.19 : 0.22));

  const startY = h * (isVertical ? 0.29 : 0.34);
  const gapY = isVertical ? 148 : 112;
  const cardW = w - padX * 2;
  const cardH = isVertical ? 112 : 84;

  items.forEach((item, idx) => {
    const triggerAt = idx === 0 ? 0.1 : idx * (scene.duration / Math.max(2, items.length + 0.4));
    const t = easeOutCubic((localTime - triggerAt) / 0.42);
    if (t <= 0.01) return;

    const y = startY + idx * gapY + (1 - t) * 28;
    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = 'rgba(24, 28, 37, 0.92)';
    ctx.strokeStyle = t > 0.85 ? 'rgba(245, 158, 11, 0.45)' : 'rgba(51, 65, 85, 0.7)';
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, padX, y, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    // Index badge
    ctx.fillStyle = '#F59E0B';
    ctx.font = `600 ${isVertical ? 34 : 28}px ${MONO_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(`0${idx + 1}`, padX + 34, y + cardH / 2);

    // Bullet text
    ctx.fillStyle = '#F1F5F9';
    ctx.font = `600 ${isVertical ? 36 : 32}px ${SANS_FONT}`;
    ctx.fillText(item, padX + 106, y + cardH / 2);
    ctx.restore();
  });
}

function drawKenBurnsScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  const progress = Math.max(0, Math.min(1, localTime / Math.max(0.1, scene.duration)));
  const zoom = 1.0 + progress * 0.14;
  const panX = (progress - 0.5) * -60;
  const panY = (progress - 0.5) * -32;

  ctx.save();
  ctx.translate(w / 2 + panX, h / 2 + panY);
  ctx.scale(zoom, zoom);
  ctx.translate(-w / 2, -h / 2);

  // Rich geometric editorial artwork (no external/AI image required)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0C1B2E');
  bg.addColorStop(0.55, '#132A45');
  bg.addColorStop(1, '#09111B');
  ctx.fillStyle = bg;
  ctx.fillRect(-100, -100, w + 200, h + 200);

  // Layered contour rings & horizon arcs
  const rand = createSeededRandom(seed + 19);
  for (let i = 0; i < 6; i++) {
    const cx = w * (0.28 + rand() * 0.44);
    const cy = h * (0.22 + rand() * 0.42);
    const rad = Math.min(w, h) * (0.14 + i * 0.085);
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(245, 158, 11, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Stylized cinema frame markers
  ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.36, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(11, 13, 17, 0.6)';
  ctx.beginPath();
  ctx.moveTo(-100, h * 0.72);
  ctx.quadraticCurveTo(w * 0.35, h * 0.54, w * 0.72, h * 0.68);
  ctx.quadraticCurveTo(w * 0.9, h * 0.74, w + 100, h * 0.62);
  ctx.lineTo(w + 100, h + 100);
  ctx.lineTo(-100, h + 100);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Measured dark scrim for high-contrast typography
  const scrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
  scrim.addColorStop(0, 'rgba(7, 9, 14, 0)');
  scrim.addColorStop(1, 'rgba(7, 9, 14, 0.86)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  const title = String(scene.props.title ?? 'Ken Burns Visual');
  const caption = String(scene.props.caption ?? '');
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${isVertical ? 64 : 62}px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h * (isVertical ? 0.5 : 0.52));
  if (caption) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 ${isVertical ? 34 : 30}px ${MONO_FONT}`;
    ctx.fillText(caption, w / 2, h * (isVertical ? 0.56 : 0.6));
  }
}

function drawQuoteScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'amber');

  const quote = String(scene.props.quote ?? 'The narration sets the clock.');
  const author = String(scene.props.author ?? 'Motion Studio');
  const t = easeOutCubic(localTime / 0.5);

  ctx.save();
  ctx.globalAlpha = t;
  ctx.translate(w / 2, h * (isVertical ? 0.41 : 0.44) + (1 - t) * 24);

  // Subtle decorative quote mark
  ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.font = `700 ${isVertical ? 140 : 120}px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('“', 0, -Math.min(w, h) * 0.16);

  const fontSize = isVertical ? 56 : 52;
  ctx.font = `600 ${fontSize}px ${SANS_FONT}`;
  ctx.fillStyle = '#F8FAFC';
  const lines = wrapText(ctx, quote, w * 0.78);
  const lineH = fontSize * 1.26;
  const topY = -((lines.length - 1) * lineH) / 2;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, 0, topY + idx * lineH);
  });

  // Hairline rule + attribution
  const divY = topY + lines.length * lineH + 22;
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(-52, divY, 104, 4);
  ctx.font = `500 ${isVertical ? 32 : 28}px ${MONO_FONT}`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(author, 0, divY + 52);

  ctx.restore();
}

function drawLowerThirdScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  seed: number
) {
  const isVertical = h > w;
  drawBackdrop(ctx, w, h, seed, localTime, 'amber');

  const name = String(scene.props.name ?? 'Master E');
  const role = String(scene.props.role ?? 'Host');
  const topic = String(scene.props.topic ?? '');
  const t = easeOutBack(localTime / 0.55);

  const cardW = w * (isVertical ? 0.8 : 0.58);
  const cardH = isVertical ? 180 : 156;
  const x = w * (isVertical ? 0.1 : 0.12) - (1 - Math.min(1, t)) * 80;
  const y = h * (isVertical ? 0.43 : 0.5);

  ctx.save();
  ctx.globalAlpha = Math.min(1, localTime / 0.3);
  ctx.fillStyle = 'rgba(18, 21, 28, 0.94)';
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
  ctx.lineWidth = 3;
  roundRectPath(ctx, x, y, cardW, cardH, 20);
  ctx.fill();
  ctx.stroke();

  // Monogram disc
  const discR = isVertical ? 48 : 42;
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(x + 76, y + cardH / 2, discR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0B0D11';
  ctx.font = `700 ${isVertical ? 40 : 34}px ${SANS_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 1).toUpperCase(), x + 76, y + cardH / 2);

  // Name & role
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${isVertical ? 48 : 42}px ${SANS_FONT}`;
  ctx.fillText(name, x + 150, y + cardH / 2 - 24);
  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 ${isVertical ? 30 : 26}px ${MONO_FONT}`;
  ctx.fillText(role, x + 150, y + cardH / 2 + 26);

  if (topic) {
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `600 ${isVertical ? 38 : 34}px ${SANS_FONT}`;
    ctx.fillText(topic, x + 8, y - 54);
  }
  ctx.restore();
}

function drawFlashSyncScene(
  ctx: CanvasRenderingContext2D,
  scene: TimelineScene,
  localTime: number,
  w: number,
  h: number,
  fps: 30 | 60
) {
  const cue = scene.cues.find((c) => c.id === 'flash') ?? scene.cues[0];
  const flashTime = cue ? cue.localTime : scene.duration * 0.6;
  const frameWindow = 2 / fps;
  const isFlashFrame = localTime >= flashTime && localTime < flashTime + frameWindow;

  if (isFlashFrame) {
    // Pure white flash frame for optical A/V sync detection
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0B0D11';
    ctx.font = `700 84px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FLASH · 1 kHz', w / 2, h / 2);
    return;
  }

  ctx.fillStyle = '#090B10';
  ctx.fillRect(0, 0, w, h);

  // Calibration reticle
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
  ctx.lineWidth = 4;
  const r = Math.min(w, h) * 0.24;
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.44, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - r - 40, h * 0.44);
  ctx.lineTo(w / 2 + r + 40, h * 0.44);
  ctx.moveTo(w / 2, h * 0.44 - r - 40);
  ctx.lineTo(w / 2, h * 0.44 + r + 40);
  ctx.stroke();

  const remaining = Math.max(0, flashTime - localTime);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 96px ${MONO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(remaining > 0 ? remaining.toFixed(2) : 'SYNC', w / 2, h * 0.44);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 32px ${SANS_FONT}`;
  ctx.fillText(
    String(scene.props.subtitle ?? 'Flash fires with 1 kHz beep'),
    w / 2,
    h * 0.44 + r + 76
  );
}

function drawKaraokeCaptions(
  ctx: CanvasRenderingContext2D,
  timeline: TimelineData,
  page: CaptionPage,
  globalTime: number,
  w: number,
  h: number
) {
  const preset = FORMAT_PRESETS[timeline.format];
  const style = timeline.captions.style;
  const position = timeline.captions.position;
  const isVertical = h > w;

  const anchorY =
    position === 'center'
      ? h * 0.52
      : position === 'bottom'
        ? h * (1 - preset.safeZone.bottom * 0.52)
        : h * (1 - preset.safeZone.bottom - 0.045);

  const fontSize = style === 'classic' ? (isVertical ? 50 : 48) : isVertical ? 64 : 58;
  ctx.save();
  ctx.font = `700 ${fontSize}px ${SANS_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Split words into visual lines matching page.lines
  const lineGroups: TimelineWord[][] = [];
  if (page.lines.length > 1) {
    const firstLineCount = page.lines[0].split(/\s+/).length;
    lineGroups.push(page.words.slice(0, firstLineCount));
    lineGroups.push(page.words.slice(firstLineCount));
  } else {
    lineGroups.push(page.words);
  }

  const lineGap = fontSize * 1.4;
  const baseTop = anchorY - ((lineGroups.length - 1) * lineGap) / 2;

  if (style === 'classic') {
    const maxLineW = Math.max(
      ...lineGroups.map((lg) =>
        ctx.measureText(lg.map((word) => word.text).join(' ')).width
      )
    );
    const padX = 48;
    const padY = 28;
    const boxW = Math.min(w * 0.9, maxLineW + padX * 2 + 40);
    const boxH = lineGroups.length * lineGap + padY;
    ctx.fillStyle = 'rgba(11, 13, 17, 0.86)';
    roundRectPath(ctx, w / 2 - boxW / 2, anchorY - boxH / 2, boxW, boxH, 16);
    ctx.fill();
  }

  lineGroups.forEach((wordsInLine, lineIdx) => {
    const ly = baseTop + lineIdx * lineGap;
    const spaceW = Math.max(isVertical ? 30 : 24, ctx.measureText(' ').width * 2.1);
    const widths = wordsInLine.map((word) => ctx.measureText(word.text).width);
    const totalW =
      widths.reduce((acc, cw) => acc + cw, 0) + spaceW * Math.max(0, wordsInLine.length - 1);

    // If a single karaoke line exceeds 90% width, scale down gracefully to prevent clipping
    const fitScale = totalW > w * 0.88 ? (w * 0.88) / totalW : 1;
    let xCursor = w / 2 - (totalW * fitScale) / 2;

    wordsInLine.forEach((word, wIdx) => {
      const cw = widths[wIdx] * fitScale;
      const cx = xCursor + cw / 2;
      const isActive = globalTime >= word.start && globalTime <= word.end + 0.06;
      const isSpoken = globalTime > word.end + 0.06;
      const sinceStart = Math.max(0, globalTime - word.start);

      let popScale = 1;
      if (style === 'karaoke-pop' && isActive) {
        // 1.0 -> 1.15 -> 1.08 over 120ms
        const p = Math.min(1, sinceStart / 0.12);
        popScale = p < 0.55 ? 1 + (p / 0.55) * 0.15 : 1.15 - ((p - 0.55) / 0.45) * 0.07;
      }

      ctx.save();
      ctx.translate(cx, ly);
      ctx.scale(fitScale * popScale, fitScale * popScale);

      if (style === 'boxed' && isActive) {
        ctx.fillStyle = '#F59E0B';
        roundRectPath(
          ctx,
          -widths[wIdx] / 2 - 18,
          -fontSize * 0.62,
          widths[wIdx] + 36,
          fontSize * 1.24,
          14
        );
        ctx.fill();
        ctx.fillStyle = '#0B0D11';
        ctx.fillText(word.text, 0, 0);
      } else {
        if (style === 'karaoke-pop' || style === 'boxed') {
          ctx.lineJoin = 'round';
          ctx.lineWidth = isVertical ? 12 : 10;
          ctx.strokeStyle = 'rgba(7, 9, 14, 0.96)';
          ctx.strokeText(word.text, 0, 0);
        }
        if (isActive) {
          ctx.fillStyle = '#FBBF24';
        } else if (isSpoken && timeline.captions.dim_spoken) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.62)';
        } else {
          ctx.fillStyle = '#FFFFFF';
        }
        ctx.fillText(word.text, 0, 0);
      }

      ctx.restore();
      xCursor += cw + spaceW * fitScale;
    });
  });

  ctx.restore();
}

function drawSafeZoneOverlay(
  ctx: CanvasRenderingContext2D,
  timeline: TimelineData,
  w: number,
  h: number
) {
  const sz = FORMAT_PRESETS[timeline.format].safeZone;
  const x = w * sz.left;
  const y = h * sz.top;
  const innerW = w * (1 - sz.left - sz.right);
  const innerH = h * (1 - sz.top - sz.bottom);

  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, innerW, innerH);

  ctx.fillStyle = 'rgba(245, 158, 11, 0.1)';
  ctx.fillRect(0, 0, w, y);
  ctx.fillRect(0, y + innerH, w, h - (y + innerH));
  ctx.fillRect(0, y, x, innerH);
  ctx.fillRect(x + innerW, y, w - (x + innerW), innerH);

  ctx.setLineDash([]);
  ctx.fillStyle = '#FBBF24';
  ctx.font = `600 22px ${MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`SAFE ZONE · ${timeline.format.toUpperCase()}`, x + 16, y + 32);
  ctx.restore();
}

export function renderStudioFrame(
  ctx: CanvasRenderingContext2D,
  timeline: TimelineData,
  time: number,
  options: { showSafeZone?: boolean; pages?: CaptionPage[] } = {}
) {
  const w = timeline.width;
  const h = timeline.height;
  const pages = options.pages ?? buildCaptionPages(timeline);
  const { scene, localTime } = getSceneAtTime(timeline, time);
  const sceneWords = timeline.words.slice(scene.wordStartIndex, scene.wordEndIndex);
  const isSpeaking = Boolean(getActiveWordInScene(sceneWords, time));
  const sceneSeed = timeline.seed + scene.index * 997;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  switch (scene.template) {
    case 'title':
      drawTitleScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'stickman-explain':
      drawStickmanScene(ctx, scene, localTime, w, h, sceneSeed, isSpeaking);
      break;
    case 'chart':
      drawChartScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'bullets':
      drawBulletsScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'image-kenburns':
      drawKenBurnsScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'quote':
      drawQuoteScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'lower-third':
      drawLowerThirdScene(ctx, scene, localTime, w, h, sceneSeed);
      break;
    case 'flash-sync':
      drawFlashSyncScene(ctx, scene, localTime, w, h, timeline.fps);
      break;
  }

  // Subtle scene progress rail at top edge
  const progressRatio = Math.max(0, Math.min(1, time / Math.max(0.01, timeline.duration)));
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, 0, w * progressRatio, 6);

  // Burned-in KaraokeCaption
  const activePage = getActivePageAtTime(pages, time);
  if (activePage) {
    drawKaraokeCaptions(ctx, timeline, activePage, time, w, h);
  }

  if (options.showSafeZone) {
    drawSafeZoneOverlay(ctx, timeline, w, h);
  }

  ctx.restore();
}

/**
 * Renders the exact same timestamp twice to offscreen canvases and compares checksums
 * to verify frame determinism in the browser.
 */
export function verifyFrameDeterminism(
  timeline: TimelineData,
  sampleTime = 1.2
): { matched: boolean; hashA: string; hashB: string } {
  const renderOnce = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 270;
    canvas.height = timeline.height > timeline.width ? 480 : 152;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-ctx';
    ctx.scale(canvas.width / timeline.width, canvas.height / timeline.height);
    renderStudioFrame(ctx, timeline, Math.min(sampleTime, Math.max(0, timeline.duration - 0.1)));
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    // Sample every 16th byte for fast deterministic digest
    let acc = '';
    for (let i = 0; i < data.length; i += 64) {
      acc += `${data[i]},${data[i + 1]},${data[i + 2]};`;
    }
    return hashContent(acc).slice(0, 12);
  };

  const hashA = renderOnce();
  const hashB = renderOnce();
  return { matched: hashA === hashB, hashA, hashB };
}
