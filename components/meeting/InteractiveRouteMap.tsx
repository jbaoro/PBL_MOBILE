'use client';

import Link from 'next/link';
import React, { useEffect, useRef, useState } from 'react';
import { IconExpand, IconExternalLink, IconPlay, IconStar, IconStop } from '@/app/components/Icons';
import { COLOR_THEMES, TRANSPORT_OPTIONS } from '@/components/meeting/ParticipantBits';
import { resolveCurrentTheme, type ThemeMode } from '@/components/ui/ThemeToggle';
import { distanceText, minutesText } from '@/features/meeting/display';
import type { MeetingParticipant } from '@/features/meeting/model';
import { haptic } from '@/lib/platform/haptics';
import type { CandidateResult, Coordinates, Location, RouteResult } from '@/lib/meetpoint/types';

export type DestinationKind = 'area' | 'place' | 'confirmed';

interface InteractiveRouteMapProps {
  people: MeetingParticipant[];
  destination?: Location;
  destinationKind?: DestinationKind;
  destinationBadge?: string;
  destinationMapHref?: string;
  showTopMapButton?: boolean;
  expandHref?: string;
  routes?: RouteResult[];
  candidates?: CandidateResult[];
  onSelectCandidate?: (candidateId: string) => void;
  focusedPersonId?: string | null;
  onFocusPersonChange?: (personId: string | null) => void;
  height?: number;
  caption?: string;
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  scaleX: number;
}

interface HitMarker {
  id: string;
  kind: 'candidate' | 'person' | 'destination';
  x: number;
  y: number;
  radius: number;
  rect?: { x: number; y: number; w: number; h: number };
}

type DestPalette = {
  pinTop: string;
  pinBottom: string;
  outerRing: string;
  starFill: string;
  pulseRgb: string;
  glowRgb: string;
  badgeBg: string;
  badgeBorder: string;
  tagBg: string;
  tagText: string;
  legendColor: string;
  defaultTag: string;
};

const DEST_PALETTES: Record<DestinationKind, DestPalette> = {
  confirmed: {
    pinTop: '#10b981',
    pinBottom: '#047857',
    outerRing: '#fbbf24',
    starFill: '#fef08a',
    pulseRgb: '16, 185, 129',
    glowRgb: '251, 191, 36',
    badgeBg: '#064e3b',
    badgeBorder: '#fbbf24',
    tagBg: '#fbbf24',
    tagText: '#064e3b',
    legendColor: '#059669',
    defaultTag: '확정 장소',
  },
  place: {
    pinTop: '#ff6b35',
    pinBottom: '#e11d48',
    outerRing: '#fde047',
    starFill: '#ffffff',
    pulseRgb: '244, 63, 94',
    glowRgb: '251, 146, 60',
    badgeBg: '#9f1239',
    badgeBorder: '#fda4af',
    tagBg: '#fef08a',
    tagText: '#881337',
    legendColor: '#e11d48',
    defaultTag: '약속장소',
  },
  area: {
    pinTop: '#3b82f6',
    pinBottom: '#1d4ed8',
    outerRing: '#fbbf24',
    starFill: '#fef08a',
    pulseRgb: '37, 99, 235',
    glowRgb: '59, 130, 246',
    badgeBg: '#1e3a8a',
    badgeBorder: '#93c5fd',
    tagBg: '#fbbf24',
    tagText: '#1e3a8a',
    legendColor: '#2563eb',
    defaultTag: '추천 지역',
  },
};

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  const spikes = 5;
  let rot = -Math.PI / 2;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i += 1) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  alpha: number
) {
  if (alpha <= 0.04) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.quadraticCurveTo(cx, cy, cx + size, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + size);
  ctx.quadraticCurveTo(cx, cy, cx - size, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function colorFor(colorId?: string) {
  return COLOR_THEMES.find((c) => c.id === colorId) ?? COLOR_THEMES[0];
}

function computeBounds(points: Coordinates[]): Bounds {
  if (!points.length) {
    return { minX: 100, maxX: 101, minY: 37.4, maxY: 37.6, scaleX: 0.79 };
  }
  const meanLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const scaleX = Math.cos((meanLat * Math.PI) / 180);
  const xs = points.map((p) => p.lng * scaleX);
  const ys = points.map((p) => p.lat);
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);

  const spanX = Math.max(maxX - minX, 0.008);
  const spanY = Math.max(maxY - minY, 0.008);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  minX = midX - spanX * 0.7;
  maxX = midX + spanX * 0.7;
  minY = midY - spanY * 0.74;
  maxY = midY + spanY * 0.74;

  return { minX, maxX, minY, maxY, scaleX };
}

/**
 * 60fps HiDPI 인터랙티브 위치·경로 시각화 Canvas.
 * - 약속장소(목적지)를 참가자 핀과 확연히 차별화된 대형 별(★) 마커 + 바운스·이중 소나 파동·회전 타겟 링·스파클 애니메이션으로 강조
 * - 약속장소 핀 또는 우상단 '카카오맵 ↗' 탭으로 실제 지도 바로가기 지원
 * - 참가자 핀 탭 시 해당 사람의 경로만 선명하게 강조 + 출발지·수단·거리·소요시간 말풍선 표시
 * - 후보 번호 핀 탭 시 즉시 해당 후보 비교 전환
 * - 라이트/다크 테마 전환 시 야간 카토그래피 팔레트 자동 동기화
 */
export const InteractiveRouteMap = React.memo(function InteractiveRouteMap({
  people,
  destination,
  destinationKind = 'area',
  destinationBadge,
  destinationMapHref,
  showTopMapButton = true,
  expandHref,
  routes,
  candidates,
  onSelectCandidate,
  focusedPersonId: controlledFocusId,
  onFocusPersonChange,
  height = 220,
  caption,
}: InteractiveRouteMapProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [internalFocusId, setInternalFocusId] = useState<string | null>(null);
  const [destFocused, setDestFocused] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const simMetaRef = useRef<{ startMs: number; celebrated: boolean }>({
    startMs: 0,
    celebrated: false,
  });

  const okRouteCount = (routes ?? []).filter((r) => r.status === 'ok').length;
  const canSimulate = Boolean(destination) && okRouteCount >= 2;

  const isControlled = controlledFocusId !== undefined;
  const focusedPersonId = isControlled ? controlledFocusId : internalFocusId;

  const setFocusedPersonId = (next: string | null) => {
    if (!isControlled) setInternalFocusId(next);
    onFocusPersonChange?.(next);
    if (next) setDestFocused(false);
  };

  const toggleSimulation = () => {
    if (!canSimulate) return;
    haptic('medium');
    if (simulating) {
      setSimulating(false);
      return;
    }
    setFocusedPersonId(null);
    setDestFocused(false);
    simMetaRef.current = { startMs: performance.now(), celebrated: false };
    setSimulating(true);
  };

  const palette = DEST_PALETTES[destinationKind];
  const badgeText = destinationBadge ?? palette.defaultTag;

  const latestRef = useRef({
    people,
    destination,
    destinationKind,
    badgeText,
    hasMapHref: Boolean(destinationMapHref),
    routes,
    candidates,
    focusedPersonId,
    destFocused,
    simulating,
    theme,
  });
  latestRef.current = {
    people,
    destination,
    destinationKind,
    badgeText,
    hasMapHref: Boolean(destinationMapHref),
    routes,
    candidates,
    focusedPersonId,
    destFocused,
    simulating,
    theme,
  };

  useEffect(() => {
    setTheme(resolveCurrentTheme());
    const onTheme = () => setTheme(resolveCurrentTheme());
    window.addEventListener('meetpoint:theme-change', onTheme);
    return () => window.removeEventListener('meetpoint:theme-change', onTheme);
  }, []);

  // 참가자가 삭제되면 포커스 해제
  useEffect(() => {
    if (focusedPersonId && !people.some((p) => p.id === focusedPersonId)) {
      if (!isControlled) setInternalFocusId(null);
      onFocusPersonChange?.(null);
    }
  }, [people, focusedPersonId, isControlled, onFocusPersonChange]);

  const stateRef = useRef<{
    width: number;
    height: number;
    bounds: Bounds | null;
    targetLat: number | null;
    targetLng: number | null;
    hits: HitMarker[];
    hoveredKey: string | null;
  }>({
    width: 380,
    height,
    bounds: null,
    targetLat: destination?.lat ?? null,
    targetLng: destination?.lng ?? null,
    hits: [],
    hoveredKey: null,
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, Math.round(rect.width));
      const h = height;
      stateRef.current.width = w;
      stateRef.current.height = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let hidden = document.hidden;

    const handleVisibility = () => {
      hidden = document.hidden;
      if (!hidden) rafId = requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const draw = (now: number) => {
      if (hidden) return;
      const st = stateRef.current;
      const {
        people: ps,
        destination: dest,
        destinationKind: dKind,
        badgeText: dBadge,
        hasMapHref,
        routes: rts,
        candidates: cands,
        focusedPersonId: focusId,
        destFocused: isDestFocus,
        simulating: isSim,
        theme: mode,
      } = latestRef.current;
      const dark = mode === 'dark';
      const pal = DEST_PALETTES[dKind];
      const w = st.width;
      const h = st.height;

      const allPts: Coordinates[] = ps.map((p) => p.origin);
      if (dest) allPts.push(dest);
      if (cands) {
        for (const c of cands) allPts.push(c.candidate);
      }

      const goalBounds = computeBounds(allPts);
      if (!st.bounds || reducedMotion) {
        st.bounds = { ...goalBounds };
      } else {
        const k = 0.14;
        st.bounds.minX += (goalBounds.minX - st.bounds.minX) * k;
        st.bounds.maxX += (goalBounds.maxX - st.bounds.maxX) * k;
        st.bounds.minY += (goalBounds.minY - st.bounds.minY) * k;
        st.bounds.maxY += (goalBounds.maxY - st.bounds.maxY) * k;
        st.bounds.scaleX = goalBounds.scaleX;
      }

      const centroid: Coordinates =
        ps.length > 0
          ? {
              lat: ps.reduce((s, p) => s + p.origin.lat, 0) / ps.length,
              lng: ps.reduce((s, p) => s + p.origin.lng, 0) / ps.length,
            }
          : { lat: 37.55, lng: 126.98 };

      const goalTarget = dest ?? centroid;
      if (st.targetLat === null || st.targetLng === null || reducedMotion) {
        st.targetLat = goalTarget.lat;
        st.targetLng = goalTarget.lng;
      } else {
        st.targetLat += (goalTarget.lat - st.targetLat) * 0.18;
        st.targetLng += (goalTarget.lng - st.targetLng) * 0.18;
      }

      const b = st.bounds;
      const padX = 34;
      const padTop = dest ? 52 : 30;
      const padBottom = dest ? 42 : 46;
      const spanX = Math.max(b.maxX - b.minX, 1e-6);
      const spanY = Math.max(b.maxY - b.minY, 1e-6);
      const availW = Math.max(120, w - padX * 2);
      const availH = Math.max(80, h - padTop - padBottom);
      const scale = Math.min(availW / spanX, availH / spanY);
      const offX = (w - spanX * scale) / 2;
      const offTop = padTop + (availH - spanY * scale) / 2;

      const project = (pt: Coordinates) => ({
        x: offX + (pt.lng * b.scaleX - b.minX) * scale,
        y: offTop + (b.maxY - pt.lat) * scale,
      });

      // 1. Background surface (Light vs Dark Cartography)
      const bg = ctx.createLinearGradient(0, 0, w, h);
      if (dark) {
        bg.addColorStop(0, '#0d1629');
        bg.addColorStop(0.55, '#111c33');
        bg.addColorStop(1, '#0c1426');
      } else {
        bg.addColorStop(0, '#f2f6ff');
        bg.addColorStop(0.55, '#f8fafc');
        bg.addColorStop(1, '#ecf2ff');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 2. Subtle dot matrix grid
      ctx.fillStyle = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.24)';
      const step = 24;
      for (let gx = 16; gx < w; gx += step) {
        for (let gy = 16; gy < h; gy += step) {
          ctx.beginPath();
          ctx.arc(gx, gy, 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Target spotlight aura + rotating target reticle + staggered dual sonar pulses
      const focusPt = project({ lat: st.targetLat, lng: st.targetLng });

      // Radial spotlight aura around the meeting point
      const auraR = dest ? 64 : 44;
      const aura = ctx.createRadialGradient(
        focusPt.x,
        focusPt.y,
        4,
        focusPt.x,
        focusPt.y,
        auraR
      );
      aura.addColorStop(0, `rgba(${pal.glowRgb}, ${dark ? 0.24 : 0.2})`);
      aura.addColorStop(0.55, `rgba(${pal.pulseRgb}, ${dark ? 0.1 : 0.08})`);
      aura.addColorStop(1, `rgba(${pal.pulseRgb}, 0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(focusPt.x, focusPt.y, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle fairness zone concentric rings
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = dark
        ? `rgba(${pal.pulseRgb}, 0.22)`
        : `rgba(${pal.pulseRgb}, 0.17)`;
      ctx.lineWidth = 1;
      for (const r of [42, 76]) {
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Rotating compass/target reticle directly around the destination anchor
      if (dest) {
        const angle = reducedMotion ? 0 : (now * 0.00055) % (Math.PI * 2);
        ctx.save();
        ctx.translate(focusPt.x, focusPt.y);
        ctx.rotate(angle);
        ctx.strokeStyle = `rgba(${pal.pulseRgb}, ${dark ? 0.55 : 0.45})`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 4 cardinal ticks
        for (let k = 0; k < 4; k += 1) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
          ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Dual staggered sonar beacon pulses
      const pulsePhases = reducedMotion ? [0.32, 0.72] : [(now % 2400) / 2400, ((now + 1200) % 2400) / 2400];
      for (const phase of pulsePhases) {
        const waveR = 14 + phase * (dest ? 46 : 36);
        const waveA = (1 - phase) * (dest ? 0.34 : 0.24);
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y, waveR, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${pal.pulseRgb}, ${waveA * 0.32})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${pal.pulseRgb}, ${waveA})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // 4. Curved participant trajectories (+ Synchronized Arrival Time-Lapse Simulation)
      const routeByPerson = new Map((rts ?? []).map((r) => [r.participantId, r]));
      const okDurations = (rts ?? [])
        .filter((r): r is Extract<RouteResult, { status: 'ok' }> => r.status === 'ok')
        .map((r) => r.durationMinutes);
      const simMaxDur = okDurations.length > 0 ? Math.max(1, ...okDurations) : 30;
      const SIM_RUN_MS = 5200;
      const SIM_HOLD_MS = 1800;
      const simElapsed = isSim ? Math.max(0, now - simMetaRef.current.startMs) : 0;
      const simProgress = isSim ? Math.min(1, simElapsed / SIM_RUN_MS) : 0;
      const simRemaining = isSim ? simMaxDur * (1 - simProgress) : 0;
      let simMovingCount = 0;

      if (isSim && simProgress >= 1 && !simMetaRef.current.celebrated) {
        simMetaRef.current.celebrated = true;
        haptic('success');
      }
      if (isSim && simElapsed > SIM_RUN_MS + SIM_HOLD_MS) {
        setSimulating(false);
      }

      const simRunners: { x: number; y: number; color: string; initial: string }[] = [];

      ps.forEach((person, idx) => {
        const themeCol = colorFor(person.color);
        const pt = project(person.origin);
        const isFocused = focusId === person.id;
        const dimmed = Boolean(focusId) && !isFocused;

        const dx = focusPt.x - pt.x;
        const dy = focusPt.y - pt.y;
        const dist = Math.hypot(dx, dy);
        const mx = (pt.x + focusPt.x) / 2;
        const my = (pt.y + focusPt.y) / 2;
        const bend = (idx % 2 === 0 ? 1 : -1) * Math.min(20, dist * 0.14);
        const cx = mx - (dy / (dist || 1)) * bend;
        const cy = my + (dx / (dist || 1)) * bend;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.quadraticCurveTo(cx, cy, focusPt.x, focusPt.y);
        ctx.strokeStyle = themeCol.text;
        ctx.globalAlpha = isSim
          ? 0.22
          : isFocused
            ? 0.92
            : dimmed
              ? 0.12
              : isDestFocus
                ? 0.52
                : dest
                  ? 0.38
                  : 0.26;
        ctx.lineWidth = isFocused ? 3 : dest ? 2 : 1.5;
        if (person.transport === 'walk' || !dest) {
          ctx.setLineDash([4, 4]);
        } else if (person.transport === 'car') {
          ctx.setLineDash([8, 4]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        if (isSim && dest) {
          const r = routeByPerson.get(person.id);
          const dur = r && r.status === 'ok' ? Math.max(1, r.durationMinutes) : null;
          if (dur !== null && simRemaining <= dur) {
            simMovingCount += 1;
            const travelT = Math.min(1, (dur - simRemaining) / dur);
            // Draw illuminated traveled segment up to travelT via de Casteljau subdivision
            const qx = pt.x + (cx - pt.x) * travelT;
            const qy = pt.y + (cy - pt.y) * travelT;
            const inv = 1 - travelT;
            const rx = inv * inv * pt.x + 2 * inv * travelT * cx + travelT * travelT * focusPt.x;
            const ry = inv * inv * pt.y + 2 * inv * travelT * cy + travelT * travelT * focusPt.y;

            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y);
            ctx.quadraticCurveTo(qx, qy, rx, ry);
            ctx.strokeStyle = themeCol.text;
            ctx.globalAlpha = 0.94;
            ctx.lineWidth = 3.2;
            ctx.stroke();

            if (travelT < 0.995) {
              simRunners.push({
                x: rx,
                y: ry,
                color: themeCol.text,
                initial: person.name.trim().charAt(0) || '참',
              });
            }
          }
        } else if (!reducedMotion && !dimmed && dist > 18) {
          const r = routeByPerson.get(person.id);
          const mins = r && r.status === 'ok' ? r.durationMinutes : 30;
          const period = Math.max(1250, Math.min(3400, mins * 55));
          const t = ((now + idx * 380) % period) / period;
          const inv = 1 - t;
          const px = inv * inv * pt.x + 2 * inv * t * cx + t * t * focusPt.x;
          const py = inv * inv * pt.y + 2 * inv * t * cy + t * t * focusPt.y;

          ctx.globalAlpha = Math.sin(t * Math.PI) * 0.95;
          ctx.beginPath();
          ctx.arc(px, py, isFocused ? 3.8 : 2.9, 0, Math.PI * 2);
          ctx.fillStyle = themeCol.text;
          ctx.fill();
        }
        ctx.restore();
      });

      // Draw moving avatar orbs during arrival-sync playback
      if (isSim && simRunners.length > 0) {
        for (const runner of simRunners) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(runner.x, runner.y, 12, 0, Math.PI * 2);
          ctx.fillStyle = `${runner.color}38`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(runner.x, runner.y, 8.2, 0, Math.PI * 2);
          ctx.fillStyle = runner.color;
          ctx.shadowColor = 'rgba(15, 23, 42, 0.3)';
          ctx.shadowBlur = 7;
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();

          ctx.font = '800 8.5px sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(runner.initial, runner.x, runner.y + 0.5);
          ctx.restore();
        }
      }

      // Golden celebration burst ring when everyone arrives simultaneously!
      if (isSim && simProgress >= 1 && dest) {
        const holdP = Math.min(1, (simElapsed - SIM_RUN_MS) / SIM_HOLD_MS);
        for (const offset of [0, 0.35]) {
          const p = Math.min(1, Math.max(0, (holdP - offset) / (1 - offset)));
          if (p <= 0 || p >= 1) continue;
          ctx.save();
          ctx.beginPath();
          ctx.arc(focusPt.x, focusPt.y, 16 + p * 68, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(251, 191, 36, ${(1 - p) * 0.95})`;
          ctx.lineWidth = 3 * (1 - p) + 1;
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. Secondary candidate markers (subdued numbered circles so primary destination dominates)
      const nextHits: HitMarker[] = [];
      if (cands && cands.length > 1) {
        cands.forEach((cand, idx) => {
          if (dest && cand.candidate.id === dest.id) return;
          const cp = project(cand.candidate);
          nextHits.push({ id: cand.candidate.id, kind: 'candidate', x: cp.x, y: cp.y, radius: 16 });
          const hovered = st.hoveredKey === `candidate:${cand.candidate.id}`;

          ctx.save();
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, hovered ? 10 : 8.4, 0, Math.PI * 2);
          ctx.fillStyle = dark ? '#1e293b' : '#ffffff';
          ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
          ctx.shadowBlur = 5;
          ctx.shadowOffsetY = 1.5;
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = hovered ? '#3b82f6' : dark ? '#64748b' : '#94a3b8';
          ctx.stroke();

          ctx.font = '800 9.5px sans-serif';
          ctx.fillStyle = hovered ? '#3b82f6' : dark ? '#cbd5e1' : '#64748b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), cp.x, cp.y + 0.5);
          ctx.restore();
        });
      }

      // 6. Participant pins (compact circular initial avatars + anti-overlap label placement)
      const placedLabels: { x1: number; y1: number; x2: number; y2: number }[] = [];
      ps.forEach((person) => {
        const themeCol = colorFor(person.color);
        const pt = project(person.origin);
        nextHits.push({ id: person.id, kind: 'person', x: pt.x, y: pt.y, radius: 17 });

        const route = routeByPerson.get(person.id);
        const isFocused = focusId === person.id;
        const dimmed = Boolean(focusId) && !isFocused;
        const hovered = st.hoveredKey === `person:${person.id}`;

        ctx.save();
        ctx.globalAlpha = dimmed ? 0.34 : 1;

        if (isFocused) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
          ctx.fillStyle = `${themeCol.text}33`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isFocused ? 11.4 : hovered ? 10.6 : 9.6, 0, Math.PI * 2);
        ctx.fillStyle = themeCol.text;
        ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
        ctx.shadowBlur = isFocused ? 9 : 5;
        ctx.shadowOffsetY = 2;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = dark ? '#0f172a' : '#ffffff';
        ctx.stroke();

        ctx.font = '800 9px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(person.name.trim().charAt(0) || '참', pt.x, pt.y + 0.5);

        const etaStr =
          route && route.status === 'ok' ? ` ${minutesText(route.durationMinutes)}` : '';
        const text = `${person.name.slice(0, 5)}${etaStr}`;
        ctx.font = '700 9.5px sans-serif';
        const tw = ctx.measureText(text).width;
        const pillW = tw + 10;
        const pillH = 16;
        const lx = Math.max(pillW / 2 + 6, Math.min(w - pillW / 2 - 6, pt.x));
        const belowLy = pt.y + 18.5;
        const aboveLy = pt.y - 19;
        const collides = (cy: number) => {
          const rx1 = lx - pillW / 2 - 2;
          const rx2 = lx + pillW / 2 + 2;
          const ry1 = cy - pillH / 2 - 2;
          const ry2 = cy + pillH / 2 + 2;
          return placedLabels.some(
            (r) => !(rx2 < r.x1 || rx1 > r.x2 || ry2 < r.y1 || ry1 > r.y2)
          );
        };
        let ly = pt.y > h - 46 ? aboveLy : belowLy;
        if (collides(ly)) {
          const alt = ly === belowLy ? aboveLy : belowLy;
          if (alt >= 34 && alt <= h - 34 && !collides(alt)) {
            ly = alt;
          }
        }
        placedLabels.push({
          x1: lx - pillW / 2,
          y1: ly - pillH / 2,
          x2: lx + pillW / 2,
          y2: ly + pillH / 2,
        });

        drawPill(ctx, lx - pillW / 2, ly - pillH / 2, pillW, pillH, 8);
        ctx.fillStyle = isFocused
          ? themeCol.text
          : dark
            ? 'rgba(19, 28, 49, 0.92)'
            : 'rgba(255, 255, 255, 0.92)';
        ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 1;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 1;
        ctx.strokeStyle = isFocused
          ? themeCol.text
          : dark
            ? 'rgba(148, 163, 184, 0.22)'
            : 'rgba(226, 232, 240, 0.95)';
        ctx.stroke();

        ctx.fillStyle = isFocused ? '#ffffff' : dark ? '#f1f5f9' : '#334155';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, lx, ly + 0.5);
        ctx.restore();
      });

      // 7. HERO Destination Marker — unmistakable star-shield pin + floating bounce + sparkles + 2-tone callout
      ctx.save();
      if (dest) {
        const destHover = st.hoveredKey === `destination:${dest.id}`;
        const bob = reducedMotion ? 0 : Math.sin(now / 360) * 3.8;
        const pinScale = destHover || isDestFocus ? 1.08 : 1;
        const lift = 2.5 + Math.max(0, -bob) + (destHover || isDestFocus ? 2 : 0);
        const pinTipY = focusPt.y + 1 + bob;

        // Ground contact ellipse shadow (breathes inversely with float height)
        const shadowScale = Math.max(0.74, 1 - lift * 0.035);
        ctx.beginPath();
        ctx.ellipse(focusPt.x, focusPt.y + 4, 12 * shadowScale, 4.2 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${pal.pulseRgb}, ${dark ? 0.42 : 0.3})`;
        ctx.fill();

        // Anchor center dot on ground coordinate
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y + 2, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = pal.outerRing;
        ctx.fill();

        // Scaled floating pin body
        ctx.save();
        ctx.translate(focusPt.x, pinTipY);
        ctx.scale(pinScale, pinScale);

        // Outer teardrop body (larger & distinct from circular participant pins)
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-16.5, -13, -17.5, -34, 0, -34);
        ctx.bezierCurveTo(17.5, -34, 16.5, -13, 0, 0);
        ctx.closePath();

        const pinGrad = ctx.createLinearGradient(0, -34, 0, 0);
        pinGrad.addColorStop(0, pal.pinTop);
        pinGrad.addColorStop(1, pal.pinBottom);
        ctx.fillStyle = pinGrad;
        ctx.shadowColor = `rgba(${pal.pulseRgb}, 0.52)`;
        ctx.shadowBlur = destHover || isDestFocus ? 16 : 12;
        ctx.shadowOffsetY = 4;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // High-contrast golden outer border + crisp inner white stroke
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = pal.outerRing;
        ctx.stroke();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Subtle glossy top highlight
        ctx.beginPath();
        ctx.ellipse(-4.5, -26.5, 4.5, 2.3, -0.45, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.fill();

        // Prominent 5-point star emblem inside the pin head
        drawStar(ctx, 0, -20.5, 7.6, 3.4);
        ctx.fillStyle = pal.starFill;
        ctx.shadowColor = 'rgba(15, 23, 42, 0.25)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // Twinkling 4-point sparkles around the hero pin
        const sp1 = reducedMotion ? 0.85 : 0.35 + 0.65 * Math.max(0, Math.sin(now / 420));
        const sp2 = reducedMotion ? 0.7 : 0.25 + 0.75 * Math.max(0, Math.sin(now / 420 + 2.1));
        const sp3 = reducedMotion ? 0.65 : 0.2 + 0.8 * Math.max(0, Math.sin(now / 520 + 4.2));
        drawSparkle(ctx, -18, -31, 4.2, pal.outerRing, sp1);
        drawSparkle(ctx, 18.5, -26, 3.6, '#ffffff', sp2);
        drawSparkle(ctx, 13.5, -36, 3, pal.outerRing, sp3);

        ctx.restore();

        // Prominent compact 2-part high-contrast callout pill: [★ SHORT TAG] Place Name ↗
        const nameLabel = dest.name.length > 12 ? `${dest.name.slice(0, 11)}…` : dest.name;
        const compactTag =
          dKind === 'confirmed'
            ? '확정'
            : dKind === 'place'
              ? '약속'
              : dBadge.replace('추천 ', '').replace(' 후보', '');
        const tagLabel = `★ ${compactTag}`;
        ctx.font = '800 9.5px sans-serif';
        const tagW = ctx.measureText(tagLabel).width + 10;
        ctx.font = '800 11.2px sans-serif';
        const nameW = ctx.measureText(nameLabel).width;
        const arrowW = hasMapHref ? 12 : 0;

        const calloutH = 24;
        const calloutW = Math.min(w - 16, tagW + nameW + arrowW + 17);
        // Smart placement: evaluate (below/above) x (center/right/left) to keep all participant pins unobstructed
        const belowY = Math.min(h - calloutH - 32, focusPt.y + 11);
        const aboveY = Math.max(40, focusPt.y - 67);
        const clampX = (x: number) => Math.max(8, Math.min(w - calloutW - 8, x));
        const xCandidates = [
          clampX(focusPt.x - calloutW / 2),
          clampX(focusPt.x - calloutW * 0.15),
          clampX(focusPt.x - calloutW * 0.85),
          w - calloutW - 8,
          8,
        ];
        const scoreRect = (rx: number, ry: number, baseBias: number) => {
          let score = baseBias;
          if (ry < 40) score += 6;
          if (ry + calloutH > h - 30) score += 6;
          for (const person of ps) {
            const pp = project(person.origin);
            // Check overlap with both participant circle AND its label pill
            if (pp.x >= rx - 14 && pp.x <= rx + calloutW + 14 && pp.y >= ry - 14 && pp.y <= ry + calloutH + 14) {
              score += 4;
            }
            const labelY = pp.y > h - 38 ? pp.y - 19 : pp.y + 18.5;
            if (pp.x >= rx - 24 && pp.x <= rx + calloutW + 24 && labelY >= ry - 10 && labelY <= ry + calloutH + 10) {
              score += 2;
            }
          }
          return score;
        };

        let bestX = xCandidates[0];
        let bestY = belowY;
        let bestScore = Infinity;
        const yCandidates: [number, number][] = [
          [belowY, focusPt.y > h - 54 ? 3 : 0],
          [aboveY, focusPt.y < 104 ? 3 : 0.4],
        ];
        for (const [cyTop, yBias] of yCandidates) {
          xCandidates.forEach((cxLeft, xi) => {
            const s = scoreRect(cxLeft, cyTop, yBias + xi * 0.25);
            if (s < bestScore) {
              bestScore = s;
              bestX = cxLeft;
              bestY = cyTop;
            }
          });
        }
        const calloutX = bestX;
        const calloutY = bestY;

        drawPill(ctx, calloutX, calloutY, calloutW, calloutH, 12.5);
        ctx.fillStyle = pal.badgeBg;
        ctx.shadowColor = `rgba(${pal.pulseRgb}, 0.42)`;
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = pal.badgeBorder;
        ctx.stroke();

        // Inner highlight tag pill ([★ 확정 장소] / [★ 약속장소])
        const tagX = calloutX + 4;
        const tagY = calloutY + 3.5;
        const tagH = calloutH - 7;
        drawPill(ctx, tagX, tagY, tagW, tagH, 9);
        ctx.fillStyle = pal.tagBg;
        ctx.fill();

        ctx.font = '800 9.5px sans-serif';
        ctx.fillStyle = pal.tagText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagLabel, tagX + tagW / 2, calloutY + calloutH / 2 + 0.5);

        // Destination place name
        ctx.font = '800 11.5px sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const textX = tagX + tagW + 6;
        ctx.fillText(nameLabel, textX, calloutY + calloutH / 2 + 0.5);

        // Map affordance arrow
        if (hasMapHref) {
          ctx.font = '800 11px sans-serif';
          ctx.fillStyle = pal.outerRing;
          ctx.textAlign = 'right';
          ctx.fillText('↗', calloutX + calloutW - 7, calloutY + calloutH / 2 + 0.5);
        }

        // Register clickable hit zone on BOTH the large pin AND the callout pill
        nextHits.push({
          id: dest.id,
          kind: 'destination',
          x: focusPt.x,
          y: focusPt.y - 17,
          radius: 24,
          rect: { x: calloutX, y: calloutY, w: calloutW, h: calloutH },
        });
      } else {
        ctx.beginPath();
        ctx.arc(focusPt.x, focusPt.y, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = '#3b82f6';
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = dark ? '#0f172a' : '#ffffff';
        ctx.fill();
        ctx.stroke();

        const label = '예상 중심';
        ctx.font = '700 10px sans-serif';
        const lw = ctx.measureText(label).width + 12;
        drawPill(ctx, focusPt.x - lw / 2, focusPt.y + 11, lw, 18, 9);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.92)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, focusPt.x, focusPt.y + 20.5);
      }
      ctx.restore();

      st.hits = nextHits;

      // 8. Live Playback HUD during Synchronized Arrival Time-Lapse (zero React re-renders)
      if (isSim && dest) {
        const arrived = simProgress >= 1;
        const hudText = arrived
          ? '★ 전원 동시 도착 완료!'
          : `도착 ${Math.max(1, Math.ceil(simRemaining))}분 전 · ${simMovingCount}/${okDurations.length}명 이동 중`;
        ctx.save();
        ctx.font = '800 11px sans-serif';
        const hw = ctx.measureText(hudText).width + 20;
        const hh = 24;
        const hx = 9;
        const hy = h - hh - 8;
        drawPill(ctx, hx, hy, hw, hh, 12);
        ctx.fillStyle = arrived ? '#fbbf24' : 'rgba(15, 23, 42, 0.9)';
        ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = arrived ? '#0f172a' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hudText, hx + hw / 2, hy + hh / 2 + 0.5);
        ctx.restore();
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    height,
    people,
    destination,
    destinationKind,
    badgeText,
    destinationMapHref,
    routes,
    candidates,
    focusedPersonId,
    destFocused,
    simulating,
    theme,
  ]);

  const handlePointer = (event: React.PointerEvent<HTMLCanvasElement>, mode: 'move' | 'down') => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const hit = [...stateRef.current.hits].reverse().find((m) => {
      if (Math.hypot(x - m.x, y - m.y) <= m.radius) return true;
      if (m.rect) {
        return (
          x >= m.rect.x &&
          x <= m.rect.x + m.rect.w &&
          y >= m.rect.y &&
          y <= m.rect.y + m.rect.h
        );
      }
      return false;
    });

    if (mode === 'move') {
      const usable =
        hit &&
        (hit.kind === 'person' ||
          hit.kind === 'destination' ||
          Boolean(onSelectCandidate));
      stateRef.current.hoveredKey = usable ? `${hit.kind}:${hit.id}` : null;
      event.currentTarget.style.cursor = usable ? 'pointer' : 'default';
      return;
    }

    if (!hit) {
      if (focusedPersonId) setFocusedPersonId(null);
      if (destFocused) setDestFocused(false);
      return;
    }

    if (hit.kind === 'destination') {
      haptic('medium');
      setFocusedPersonId(null);
      if (destFocused && destinationMapHref) {
        window.open(destinationMapHref, '_blank', 'noopener,noreferrer');
        return;
      }
      setDestFocused((prev) => !prev);
    } else if (hit.kind === 'person') {
      haptic('light');
      setDestFocused(false);
      setFocusedPersonId(focusedPersonId === hit.id ? null : hit.id);
    } else if (hit.kind === 'candidate' && onSelectCandidate) {
      haptic('light');
      setFocusedPersonId(null);
      setDestFocused(false);
      onSelectCandidate(hit.id);
    }
  };

  const focusedPerson = focusedPersonId ? people.find((p) => p.id === focusedPersonId) : undefined;
  const focusedRoute = focusedPerson
    ? (routes ?? []).find((r) => r.participantId === focusedPerson.id)
    : undefined;
  const focusedTransportLabel = focusedPerson
    ? TRANSPORT_OPTIONS.find((t) => t.value === focusedPerson.transport)?.label ?? ''
    : '';

  const hasMultipleCandidates = (candidates?.length ?? 0) > 1 && Boolean(onSelectCandidate);
  const dark = theme === 'dark';

  return (
    <figure style={{ margin: '12px 0 0' }}>
      <div
        ref={wrapRef}
        style={{
          position: 'relative',
          width: '100%',
          height,
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid var(--border)',
          background: dark ? '#0d1629' : '#f2f6ff',
        }}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={
            destination
              ? `${people.map((p) => p.name).join(', ')} 출발지와 약속장소 ${destination.name} 위치 관계`
              : `${people.map((p) => p.name).join(', ')} 출발지 분포 미리보기`
          }
          onPointerMove={(e) => handlePointer(e, 'move')}
          onPointerDown={(e) => handlePointer(e, 'down')}
          style={{ display: 'block', width: '100%', height: '100%' }}
        />

        {/* Top-left Legend: distinguishes Destination Star vs Participant Origin at a glance */}
        {destination && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 9,
              left: 9,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 9px',
              borderRadius: 999,
              background: dark ? 'rgba(15, 23, 42, 0.8)' : 'rgba(255, 255, 255, 0.88)',
              border: dark ? '1px solid rgba(148, 163, 184, 0.22)' : '1px solid rgba(226, 232, 240, 0.95)',
              backdropFilter: 'blur(8px)',
              fontSize: 10.5,
              fontWeight: 700,
              color: dark ? '#e2e8f0' : '#334155',
              pointerEvents: 'none',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: palette.legendColor }}>
              <IconStar size={11} color={palette.legendColor} />
              <span>{badgeText}</span>
            </span>
            <span style={{ opacity: 0.35 }}>·</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: '#64748b',
                  display: 'inline-block',
                }}
              />
              <span>출발지</span>
            </span>
          </div>
        )}

        {/* Top-right Quick Actions: Expand full map & Direct Kakao Map jump */}
        {(expandHref || (showTopMapButton && destinationMapHref)) && (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            {expandHref && (
              <Link
                href={expandHref}
                aria-label="약속장소 지도 크게 보기"
                title="약속장소 지도 크게 보기"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 28,
                  height: 28,
                  borderRadius: 9,
                  background: dark ? 'rgba(15, 23, 42, 0.84)' : 'rgba(255, 255, 255, 0.92)',
                  border: dark
                    ? '1px solid rgba(148, 163, 184, 0.24)'
                    : '1px solid rgba(203, 213, 225, 0.9)',
                  color: dark ? '#e2e8f0' : '#334155',
                  backdropFilter: 'blur(8px)',
                  textDecoration: 'none',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.1)',
                }}
              >
                <IconExpand size={13} />
              </Link>
            )}
            {showTopMapButton && destinationMapHref && (
              <a
                href={destinationMapHref}
                target="_blank"
                rel="noreferrer"
                aria-label="카카오맵에서 약속장소 바로 보기"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 28,
                  padding: '0 9px',
                  borderRadius: 9,
                  background: palette.badgeBg,
                  border: `1px solid ${palette.badgeBorder}`,
                  color: '#ffffff',
                  fontSize: 11,
                  fontWeight: 800,
                  textDecoration: 'none',
                  boxShadow: '0 4px 10px -2px rgba(15, 23, 42, 0.28)',
                }}
              >
                <span>카카오맵</span>
                <IconExternalLink size={11} color={palette.outerRing} />
              </a>
            )}
          </div>
        )}

        {/* Bottom Interactive Context Bar */}
        {focusedPerson ? (
          <button
            type="button"
            onClick={() => setFocusedPersonId(null)}
            style={{
              position: 'absolute',
              left: 9,
              right: 9,
              bottom: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '6px 11px',
              borderRadius: 11,
              background: 'rgba(15, 23, 42, 0.9)',
              color: '#ffffff',
              fontSize: 11.5,
              fontWeight: 600,
              backdropFilter: 'blur(8px)',
              textAlign: 'left',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <b>{focusedPerson.name}</b> · {focusedPerson.origin.name} ({focusedTransportLabel})
              {focusedRoute?.status === 'ok'
                ? ` · ${minutesText(focusedRoute.durationMinutes)}${
                    distanceText(focusedRoute.distanceMeters)
                      ? ` (${distanceText(focusedRoute.distanceMeters)})`
                      : ''
                  }`
                : ''}
            </span>
            <span style={{ opacity: 0.72, flexShrink: 0 }}>해제</span>
          </button>
        ) : destFocused && destination ? (
          <div
            style={{
              position: 'absolute',
              left: 9,
              right: 9,
              bottom: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '6px 10px',
              borderRadius: 11,
              background: palette.badgeBg,
              border: `1px solid ${palette.badgeBorder}`,
              color: '#ffffff',
              fontSize: 11.5,
              fontWeight: 700,
              backdropFilter: 'blur(8px)',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <IconStar size={12} color={palette.outerRing} />
              <b style={{ flexShrink: 0 }}>{destination.name}</b>
              <span style={{ opacity: 0.8, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {destination.address}
              </span>
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {destinationMapHref && (
                <a
                  href={destinationMapHref}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '3px 8px',
                    borderRadius: 999,
                    background: palette.tagBg,
                    color: palette.tagText,
                    fontSize: 11,
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  <span>지도 열기</span>
                  <IconExternalLink size={10} />
                </a>
              )}
              <button
                type="button"
                onClick={() => setDestFocused(false)}
                style={{
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.78)',
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 4px',
                }}
              >
                닫기
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              left: 9,
              right: 9,
              bottom: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: simulating ? 'flex-end' : 'space-between',
              gap: 6,
              pointerEvents: 'none',
            }}
          >
            {!simulating && (
              <span
                aria-hidden="true"
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(15, 23, 42, 0.72)',
                  color: '#ffffff',
                  fontSize: 10.5,
                  fontWeight: 600,
                  backdropFilter: 'blur(6px)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {hasMultipleCandidates
                  ? '별(★) 핀으로 지도 · 번호·참가자 비교'
                  : destination
                    ? '별(★) 핀으로 지도 · 참가자 경로 보기'
                    : '참가자 핀을 눌러 출발지 확인'}
              </span>
            )}
            {canSimulate && (
              <button
                type="button"
                onClick={toggleSimulation}
                aria-pressed={simulating}
                aria-label={simulating ? '동시 도착 시뮬레이션 정지' : '동시 도착 시뮬레이션 재생'}
                style={{
                  pointerEvents: 'auto',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 24,
                  padding: '0 9px',
                  borderRadius: 999,
                  background: simulating ? '#ef4444' : 'rgba(15, 23, 42, 0.86)',
                  border: simulating
                    ? '1px solid rgba(254, 202, 202, 0.5)'
                    : `1px solid ${palette.outerRing}`,
                  color: '#ffffff',
                  fontSize: 10.5,
                  fontWeight: 800,
                  backdropFilter: 'blur(6px)',
                  flexShrink: 0,
                  boxShadow: '0 4px 10px -2px rgba(15, 23, 42, 0.3)',
                }}
              >
                {simulating ? (
                  <>
                    <IconStop size={9} color="#ffffff" />
                    <span>정지</span>
                  </>
                ) : (
                  <>
                    <IconPlay size={9} color={palette.outerRing} />
                    <span>동시 도착</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
      {caption && (
        <figcaption
          style={{
            marginTop: 7,
            fontSize: 11.5,
            color: 'var(--text-muted)',
            textAlign: 'center',
          }}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  );
});
