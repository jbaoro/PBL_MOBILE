/**
 * 확정된 약속을 단톡방·스토리에 올리기 좋은 고해상도 PNG 초대장으로 만든다.
 * - 외부 라이브러리·서버 요청 없이 브라우저 Canvas 로 생성
 * - 참가자의 출발지 주소는 개인정보 보호를 위해 절대 넣지 않는다. (위치 그림에도 이름 첫 글자만)
 *
 * 꾸미기(features/meeting/invite.ts): 테마 8종, 한마디 메모, 위치 관계 그림, 형식(카드형·세로형 스토리)
 *
 * 그리는 방식: 초대장을 '구역(Section)'으로 나누고, 구역마다 먼저 높이를 잰 뒤 전체 크기를 정하고 그린다.
 * 그래서 참가자 수·주소 길이·한마디 유무가 달라도 내용이 겹치거나 잘리지 않는다.
 */
import { COLOR_THEMES } from '@/components/meeting/ParticipantBits';
import { balanceScore, categoryText, minutesText, projectPoints } from '@/features/meeting/display';
import {
  inviteTheme,
  normalizeInviteOptions,
  type InviteOptions,
  type InvitePattern,
  type InviteTheme,
} from '@/features/meeting/invite';
import type { MeetingDraft } from '@/features/meeting/model';
import { SHARE_STATUS_LABEL, scheduleText } from '@/features/meeting/share';
import type { Transport } from '@/lib/meetpoint/types';

const TRANSPORT_LABEL: Record<Transport, string> = { transit: '대중교통', car: '자동차', walk: '도보' };
const FONT = 'sans-serif';
const INK = '#0f172a';
const SUB = '#64748b';
const MUTED = '#94a3b8';
const LINE = '#e2e8f0';

type Ctx = CanvasRenderingContext2D;
/** 초대장의 한 구역: 높이를 먼저 알려주고, 카드 왼쪽 x·위쪽 y·카드 폭 w 를 받아 그린다. */
type Section = { height: number; draw: (ctx: Ctx, x: number, y: number, w: number) => void };

// ── 그리기 도구 ────────────────────────────────────────────────

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function truncateText(ctx: Ctx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

/**
 * 줄바꿈: 띄어쓰기 단위로 나누고, 한 단어가 한 줄보다 길 때만 글자 단위로 자른다.
 * ('하나씩'이 '하나 / 씩'처럼 단어 중간에서 끊기지 않게) maxLines 를 넘으면 마지막 줄을 … 로 줄인다.
 */
function wrapLines(ctx: Ctx, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = '';
  const fits = (value: string) => ctx.measureText(value).width <= maxWidth;
  for (const word of text.split(' ').filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (fits(candidate)) { current = candidate; continue; }
    if (current) lines.push(current);
    current = '';
    for (const char of Array.from(word)) { // 한 줄보다 긴 단어만 글자 단위로
      if (current && !fits(current + char)) { lines.push(current); current = char; } else current += char;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncateText(ctx, `${kept[maxLines - 1]}${lines[maxLines]}`, maxWidth);
  return kept;
}

/** 매번 같은 무늬가 나오도록 고정된 순서의 난수 */
function seededRandom(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * 테마별 장식 무늬. 흩뿌리는 무늬(별·색종이·꽃잎·낙엽·눈)는 avoid 영역(글자 자리)에는 그리지 않아
 * 제목·날짜가 가려지지 않게 한다. 줄무늬·물결은 옅은 선이라 그대로 둔다.
 */
function drawPattern(ctx: Ctx, pattern: InvitePattern, x: number, y: number, w: number, h: number, avoid: Rect[] = []) {
  const rand = seededRandom(Math.round(w * 7 + h * 13));
  const blocked = (px: number, py: number) => avoid.some((r) => px > r.x - 8 && px < r.x + r.w + 8 && py > r.y - 8 && py < r.y + r.h + 8);
  // 흩뿌리는 무늬의 다음 위치 (글자 자리는 다시 뽑는다, 최대 12번)
  const spot = () => {
    for (let tries = 0; tries < 12; tries++) {
      const px = x + rand() * w, py = y + rand() * h;
      if (!blocked(px, py)) return { px, py };
    }
    return null;
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const white = (a: number) => `rgba(255, 255, 255, ${a})`;
  switch (pattern) {
    case 'glow':
      ctx.beginPath();
      ctx.arc(x + w - 26, y + 20, 74, 0, Math.PI * 2);
      ctx.fillStyle = white(0.14);
      ctx.fill();
      break;
    case 'stars':
      for (let i = 0; i < 26; i++) {
        const at = spot();
        if (!at) continue;
        const sx = at.px, sy = at.py, r = 1 + rand() * 2.6;
        ctx.fillStyle = i % 5 === 0 ? 'rgba(250, 204, 21, 0.85)' : white(0.25 + rand() * 0.4);
        ctx.beginPath();
        for (let k = 0; k < 8; k++) { // 네 갈래 별
          const ang = (k * Math.PI) / 4;
          const rr = k % 2 === 0 ? r * 2.2 : r * 0.6;
          ctx.lineTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr);
        }
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'confetti': {
      const colors = ['rgba(255,255,255,0.55)', 'rgba(253,224,71,0.8)', 'rgba(125,211,252,0.75)', 'rgba(187,247,208,0.75)'];
      for (let i = 0; i < 34; i++) {
        const at = spot();
        if (!at) continue;
        ctx.save();
        ctx.translate(at.px, at.py);
        ctx.rotate(rand() * Math.PI);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(-4, -1.6, 8, 3.2);
        ctx.restore();
      }
      break;
    }
    case 'stripes':
      ctx.strokeStyle = white(0.12);
      ctx.lineWidth = 10;
      for (let sx = x - h; sx < x + w + h; sx += 28) {
        ctx.beginPath();
        ctx.moveTo(sx, y + h);
        ctx.lineTo(sx + h, y);
        ctx.stroke();
      }
      break;
    case 'petals':
      for (let i = 0; i < 18; i++) {
        const at = spot();
        if (!at) continue;
        ctx.save();
        ctx.translate(at.px, at.py);
        ctx.rotate(rand() * Math.PI);
        ctx.fillStyle = i % 2 ? 'rgba(251, 207, 232, 0.75)' : white(0.35);
        ctx.beginPath();
        ctx.ellipse(0, 0, 6, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    case 'waves':
      ctx.strokeStyle = white(0.22);
      ctx.lineWidth = 2;
      for (let row = 0; row < 5; row++) {
        const wy = y + h * 0.35 + row * 16;
        ctx.beginPath();
        for (let sx = 0; sx <= w; sx += 4) ctx.lineTo(x + sx, wy + Math.sin((sx + row * 20) / 18) * 5);
        ctx.stroke();
      }
      break;
    case 'leaves':
      for (let i = 0; i < 14; i++) {
        const at = spot();
        if (!at) continue;
        ctx.save();
        ctx.translate(at.px, at.py);
        ctx.rotate(rand() * Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(254, 215, 170, 0.8)' : white(0.28);
        ctx.beginPath();
        ctx.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(180, 83, 9, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.stroke();
        ctx.restore();
      }
      break;
    case 'snow':
      for (let i = 0; i < 40; i++) {
        const at = spot();
        if (!at) continue;
        ctx.beginPath();
        ctx.arc(at.px, at.py, 0.8 + rand() * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = white(0.35 + rand() * 0.5);
        ctx.fill();
      }
      break;
  }
  ctx.restore();
}

// ── 구역 만들기 ────────────────────────────────────────────────
// 모든 구역은 카드 안쪽 여백 20 을 쓴다. (ix = x + 20, iw = w - 40)

/** 머리 부분: (배지) · 모임 이름 · 일시. 테마 그라데이션과 무늬 */
function headerSection(meeting: MeetingDraft, theme: InviteTheme, withBadge: boolean): Section {
  const when = scheduleText(meeting.scheduledAt) ?? '일시 추후 협의';
  const height = withBadge ? 134 : 104;
  return {
    height,
    draw(c, x, y, w) {
      // 글자 자리를 먼저 재서, 장식 무늬가 그 위에 오지 않게 한다.
      const badgeText = `MeetPoint · ${SHARE_STATUS_LABEL.final}`;
      c.font = `700 11px ${FONT}`;
      const badgeW = Math.ceil(c.measureText(badgeText).width) + 24;
      const textTop = withBadge ? y + 54 : y + 18;
      c.font = `800 22px ${FONT}`;
      const title = truncateText(c, meeting.title || '약속 초대장', w - 40);
      const titleW = c.measureText(title).width;
      c.font = `600 13px ${FONT}`;
      const date = truncateText(c, when, w - 40);
      const dateW = c.measureText(date).width;
      const avoid: Rect[] = [
        { x: x + 20, y: textTop + 4, w: titleW, h: 28 },
        { x: x + 20, y: textTop + 38, w: dateW, h: 20 },
      ];
      if (withBadge) avoid.push({ x: x + 20, y: y + 18, w: badgeW, h: 24 });

      c.save();
      roundRect(c, x, y, w, height, 24);
      c.clip();
      const grad = c.createLinearGradient(x, y, x + w, y + height);
      grad.addColorStop(0, theme.header[0]);
      grad.addColorStop(1, theme.header[1]);
      c.fillStyle = grad;
      c.fillRect(x, y, w, height);
      drawPattern(c, theme.pattern, x, y, w, height, avoid);
      c.restore();

      c.textBaseline = 'middle';
      if (withBadge) {
        c.font = `700 11px ${FONT}`;
        roundRect(c, x + 20, y + 18, badgeW, 24, 12);
        c.fillStyle = 'rgba(255, 255, 255, 0.2)';
        c.fill();
        c.fillStyle = '#ffffff';
        c.fillText(badgeText, x + 32, y + 30.5);
      }
      c.font = `800 22px ${FONT}`;
      c.fillStyle = '#ffffff';
      c.fillText(title, x + 20, textTop + 18);
      c.font = `600 13px ${FONT}`;
      c.fillStyle = 'rgba(255, 255, 255, 0.9)';
      c.fillText(date, x + 20, textTop + 48);
    },
  };
}

/** 한마디 메모: 따옴표 상자, 최대 3줄 */
function memoSection(ctx: Ctx, memo: string, theme: InviteTheme, cardW: number): Section | null {
  if (!memo) return null;
  ctx.font = `700 14px ${FONT}`;
  const lines = wrapLines(ctx, `“${memo}”`, cardW - 40 - 32, 3);
  const boxH = 24 + lines.length * 20;
  return {
    height: 16 + boxH,
    draw(c, x, y, w) {
      const top = y + 16;
      roundRect(c, x + 20, top, w - 40, boxH, 14);
      c.fillStyle = theme.soft;
      c.fill();
      roundRect(c, x + 20, top, 4, boxH, 2);
      c.fillStyle = theme.accent;
      c.fill();
      c.font = `700 14px ${FONT}`;
      c.fillStyle = INK;
      c.textBaseline = 'middle';
      lines.forEach((line, i) => c.fillText(line, x + 36, top + 22 + i * 20));
    },
  };
}

/** 장소: 분류 칩 · 가게 이름 · 주소(최대 2줄) */
function venueSection(ctx: Ctx, meeting: MeetingDraft, theme: InviteTheme, cardW: number): Section {
  const place = meeting.selectedPlace!;
  const cat = categoryText(place.category);
  ctx.font = `500 12.5px ${FONT}`;
  const address = wrapLines(ctx, place.address, cardW - 40, 2);
  const height = 20 + (cat ? 30 : 0) + 28 + address.length * 18 + 8;
  return {
    height,
    draw(c, x, y, w) {
      let ty = y + 20;
      c.textBaseline = 'middle';
      if (cat) {
        c.font = `700 11px ${FONT}`;
        roundRect(c, x + 20, ty, c.measureText(cat).width + 16, 22, 11);
        c.fillStyle = theme.soft;
        c.fill();
        c.fillStyle = theme.accent;
        c.fillText(cat, x + 28, ty + 11.5);
        ty += 30;
      }
      c.font = `800 20px ${FONT}`;
      c.fillStyle = INK;
      c.fillText(truncateText(c, place.name, w - 40), x + 20, ty + 12);
      ty += 28;
      c.font = `500 12.5px ${FONT}`;
      c.fillStyle = SUB;
      address.forEach((line, i) => c.fillText(line, x + 20, ty + 9 + i * 18));
    },
  };
}

/** 지표 3칸: 최대 소요 · 시간 편차 · 균형도 */
function metricsSection(meeting: MeetingDraft): Section | null {
  const metrics = meeting.placeRoutes?.metrics;
  if (!metrics) return null;
  const stats = [
    { label: '최대 소요', val: minutesText(metrics.maxMinutes) },
    { label: '시간 편차', val: minutesText(metrics.gapMinutes) },
    { label: '균형도', val: `${balanceScore(metrics)}점` },
  ];
  return {
    height: 12 + 46,
    draw(c, x, y, w) {
      const boxW = (w - 40 - 16) / 3;
      stats.forEach((item, i) => {
        const bx = x + 20 + i * (boxW + 8);
        roundRect(c, bx, y + 12, boxW, 46, 12);
        c.fillStyle = '#f8fafc';
        c.fill();
        c.strokeStyle = LINE;
        c.lineWidth = 1;
        c.stroke();
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `600 10.5px ${FONT}`;
        c.fillStyle = SUB;
        c.fillText(item.label, bx + boxW / 2, y + 12 + 15);
        c.font = `800 14px ${FONT}`;
        c.fillStyle = i === 2 ? '#059669' : INK;
        c.fillText(item.val, bx + boxW / 2, y + 12 + 33);
      });
      c.textAlign = 'left';
    },
  };
}

/** 위치 관계 그림: 출발지(이름 첫 글자)와 장소를 점선으로 잇는다. 실제 지도·축척 아님 */
function mapSection(meeting: MeetingDraft, theme: InviteTheme): Section | null {
  const place = meeting.selectedPlace;
  if (!place || meeting.participants.length === 0) return null;
  const boxH = 150;
  return {
    height: 14 + boxH,
    draw(c, x, y, w) {
      const bx = x + 20, by = y + 14, bw = w - 40;
      roundRect(c, bx, by, bw, boxH, 14);
      c.fillStyle = '#f8fafc';
      c.fill();
      c.strokeStyle = LINE;
      c.lineWidth = 1;
      c.stroke();
      // 옅은 격자 (지도 느낌)
      c.save();
      roundRect(c, bx, by, bw, boxH, 14);
      c.clip();
      c.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      for (let gx = bx + 20; gx < bx + bw; gx += 24) { c.beginPath(); c.moveTo(gx, by); c.lineTo(gx, by + boxH); c.stroke(); }
      for (let gy = by + 18; gy < by + boxH; gy += 24) { c.beginPath(); c.moveTo(bx, gy); c.lineTo(bx + bw, gy); c.stroke(); }
      c.restore();

      const points = projectPoints([...meeting.participants.map((p) => p.origin), place], bw, boxH - 18, 26);
      const target = points[points.length - 1];
      const at = (p: { x: number; y: number }) => ({ px: bx + p.x, py: by + p.y });
      const { px: tx, py: ty } = at(target);
      c.save();
      c.setLineDash([4, 4]);
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 1.6;
      meeting.participants.forEach((_, i) => {
        const { px, py } = at(points[i]);
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(tx, ty);
        c.stroke();
      });
      c.restore();
      // 참가자 (색 원 + 이름 첫 글자) — 장소 핀이 가려지지 않게 먼저 그린다
      meeting.participants.forEach((person, i) => {
        const color = COLOR_THEMES.find((item) => item.id === person.color) ?? COLOR_THEMES[0];
        const { px, py } = at(points[i]);
        c.beginPath();
        c.arc(px, py, 10, 0, Math.PI * 2);
        c.fillStyle = color.bg;
        c.fill();
        c.lineWidth = 1.6;
        c.strokeStyle = color.text;
        c.stroke();
        c.font = `800 10px ${FONT}`;
        c.fillStyle = color.text;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(person.name.trim().charAt(0) || '참', px, py + 0.5);
      });
      // 장소 핀 (맨 위) + 장소 이름 꼬리표
      c.beginPath();
      c.arc(tx, ty, 18, 0, Math.PI * 2);
      c.fillStyle = `${theme.accent}22`;
      c.fill();
      c.beginPath();
      c.arc(tx, ty, 8, 0, Math.PI * 2);
      c.fillStyle = theme.accent;
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = '#ffffff';
      c.stroke();
      c.font = `800 10.5px ${FONT}`;
      const tag = truncateText(c, place.name, 110);
      const tagW = c.measureText(tag).width + 14;
      // 꼬리표는 핀 오른쪽에, 공간이 없으면 왼쪽에
      const tagX = tx + 14 + tagW <= bx + bw - 6 ? tx + 14 : tx - 14 - tagW;
      const tagY = Math.min(Math.max(ty - 10, by + 6), by + boxH - 26);
      roundRect(c, tagX, tagY, tagW, 20, 10);
      c.fillStyle = theme.accent;
      c.fill();
      c.fillStyle = '#ffffff';
      c.textAlign = 'left';
      c.fillText(tag, tagX + 7, tagY + 10.5);
      c.font = `500 9.5px ${FONT}`;
      c.fillStyle = MUTED;
      c.fillText('출발지와 약속 장소의 위치 관계 (실제 지도·축척 아님)', bx + 10, by + boxH - 10);
    },
  };
}

/** 티켓 점선 구분선 (양옆 반원 홈은 배경색으로 칠해 뚫린 것처럼 보이게) */
function dividerSection(notchColor: string): Section {
  return {
    height: 30,
    draw(c, x, y, w) {
      const ly = y + 18;
      c.save();
      c.setLineDash([5, 5]);
      c.strokeStyle = LINE;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(x + 18, ly);
      c.lineTo(x + w - 18, ly);
      c.stroke();
      c.restore();
      c.fillStyle = notchColor;
      c.beginPath();
      c.arc(x, ly, 9, 0, Math.PI * 2);
      c.arc(x + w, ly, 9, 0, Math.PI * 2);
      c.fill();
    },
  };
}

/** 참가자별 예상 이동시간 (출발지 주소 없음) */
function participantsSection(meeting: MeetingDraft): Section {
  const rowH = 44;
  const routes = meeting.placeRoutes?.routes ?? [];
  const people = meeting.participants;
  const longest = Math.max(1, ...routes.map((r) => (r.status === 'ok' ? r.durationMinutes : 0)));
  return {
    height: 32 + people.length * rowH,
    draw(c, x, y, w) {
      c.textBaseline = 'middle';
      c.font = `700 12.5px ${FONT}`;
      c.fillStyle = '#334155';
      c.fillText('참가자 예상 이동시간', x + 20, y + 12);
      people.forEach((person, i) => {
        const ry = y + 32 + i * rowH;
        const color = COLOR_THEMES.find((item) => item.id === person.color) ?? COLOR_THEMES[0];
        const route = routes.find((r) => r.participantId === person.id);
        const mins = route?.status === 'ok' ? route.durationMinutes : null;
        c.beginPath();
        c.arc(x + 33, ry + 11, 13, 0, Math.PI * 2);
        c.fillStyle = color.bg;
        c.fill();
        c.lineWidth = 1.5;
        c.strokeStyle = color.border;
        c.stroke();
        c.font = `800 11px ${FONT}`;
        c.fillStyle = color.text;
        c.textAlign = 'center';
        c.fillText(person.name.trim().charAt(0) || '참', x + 33, ry + 11.5);
        c.textAlign = 'left';
        c.font = `700 13px ${FONT}`;
        c.fillStyle = INK;
        c.fillText(truncateText(c, `${person.name} · ${TRANSPORT_LABEL[person.transport]}`, w - 140), x + 56, ry + 4);
        c.font = `800 13px ${FONT}`;
        c.fillStyle = mins !== null && mins === longest && people.length > 1 ? '#d97706' : INK;
        c.textAlign = 'right';
        c.fillText(mins !== null ? minutesText(mins) : '확인 불가', x + w - 20, ry + 4);
        c.textAlign = 'left';
        const barX = x + 56, barW = w - 76;
        roundRect(c, barX, ry + 17, barW, 6, 3);
        c.fillStyle = '#edf2f7';
        c.fill();
        if (mins !== null) {
          roundRect(c, barX, ry + 17, barW * Math.max(0.08, Math.min(1, mins / longest)), 6, 3);
          c.fillStyle = color.text;
          c.fill();
        }
      });
    },
  };
}

function footerSection(): Section {
  return {
    height: 34,
    draw(c, x, y, w) {
      c.font = `500 11px ${FONT}`;
      c.fillStyle = MUTED;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('MeetPoint · 조회 시점 기준 예상 이동시간 (출발지 주소 비공개)', x + w / 2, y + 16);
      c.textAlign = 'left';
    },
  };
}

function buildSections(ctx: Ctx, meeting: MeetingDraft, options: InviteOptions, theme: InviteTheme, cardW: number,
  opts: { badge: boolean; map: boolean; notchColor: string }): Section[] {
  return [
    headerSection(meeting, theme, opts.badge),
    memoSection(ctx, options.memo, theme, cardW),
    venueSection(ctx, meeting, theme, cardW),
    metricsSection(meeting),
    opts.map ? mapSection(meeting, theme) : null,
    dividerSection(opts.notchColor),
    participantsSection(meeting),
    footerSection(),
  ].filter((section): section is Section => section !== null);
}

const totalHeight = (sections: Section[]) => sections.reduce((sum, s) => sum + s.height, 0);

function drawCard(ctx: Ctx, sections: Section[], x: number, y: number, w: number) {
  const h = totalHeight(sections);
  roundRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  let cy = y;
  for (const section of sections) {
    section.draw(ctx, x, cy, w);
    cy += section.height;
  }
}

// ── 초대장 그리기 ──────────────────────────────────────────────

/**
 * 초대장 캔버스를 만든다. 확정된 장소·이동시간이 없으면 null.
 * - card: 폭 440(×2배 해상도), 높이는 내용에 맞춤
 * - story: 1080×1920 (9:16). 내용이 길면 위치 그림을 먼저 빼고, 그래도 길면 카드를 줄여서 맞춘다.
 */
export function drawInvitation(meeting: MeetingDraft, rawOptions?: Partial<InviteOptions>): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !meeting.selectedPlace || !meeting.placeRoutes) return null;
  const options = normalizeInviteOptions({ ...meeting.invite, ...rawOptions });
  const theme = inviteTheme(options.theme);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (options.format === 'card') {
    const W = 440, pad = 20, cardW = W - pad * 2, scale = 2;
    const sections = buildSections(ctx, meeting, options, theme, cardW, { badge: true, map: options.showMap, notchColor: theme.background[0] });
    const H = pad * 2 + totalHeight(sections);
    canvas.width = W * scale;
    canvas.height = Math.ceil(H * scale);
    ctx.scale(scale, scale);
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, theme.background[0]);
    bg.addColorStop(1, theme.background[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    drawCard(ctx, sections, pad, pad, cardW);
    return canvas;
  }

  // 세로형 스토리 (논리 크기 360×640, 3배 → 1080×1920)
  const W = 360, H = 640, scale = 3, cardW = 320, top = 96, bottom = 44;
  const available = H - top - bottom;
  let sections = buildSections(ctx, meeting, options, theme, cardW, { badge: false, map: options.showMap, notchColor: theme.header[1] });
  if (totalHeight(sections) > available && options.showMap) {
    sections = buildSections(ctx, meeting, options, theme, cardW, { badge: false, map: false, notchColor: theme.header[1] });
  }
  canvas.width = W * scale;
  canvas.height = H * scale;
  ctx.scale(scale, scale);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.header[0]);
  bg.addColorStop(1, theme.header[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  const badgeText = `MeetPoint · ${SHARE_STATUS_LABEL.final}`;
  ctx.font = `700 12px ${FONT}`;
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 26;
  // 위쪽 배지·문구와 아래 안내 문구 자리는 비워 둔다. (카드는 무늬 위에 덮어 그린다)
  drawPattern(ctx, theme.pattern, 0, 0, W, H, [
    { x: (W - badgeW) / 2, y: 30, w: badgeW, h: 56 },
    { x: 60, y: H - 34, w: W - 120, h: 24 },
  ]);
  roundRect(ctx, (W - badgeW) / 2, 30, badgeW, 26, 13);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, W / 2, 43.5);
  ctx.font = `800 17px ${FONT}`;
  ctx.fillText('여기서 만나요', W / 2, 76);

  const needed = totalHeight(sections);
  const fit = Math.min(1, available / needed); // 너무 길면 카드 전체를 줄인다
  const drawnH = needed * fit;
  const cardY = top + (available - drawnH) / 2;
  ctx.save();
  ctx.translate((W - cardW * fit) / 2, cardY);
  ctx.scale(fit, fit);
  ctx.textAlign = 'left';
  drawCard(ctx, sections, 0, 0, cardW);
  ctx.restore();

  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.textAlign = 'center';
  ctx.fillText('MeetPoint · 모두에게 공평한 약속 장소', W / 2, H - 22);
  return canvas;
}

export async function generateInvitationPng(meeting: MeetingDraft, options?: Partial<InviteOptions>): Promise<Blob | null> {
  const canvas = drawInvitation(meeting, options);
  if (!canvas) return null;
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png', 1));
}

/** 화면 미리보기용 이미지 주소 (data URL). 확정 전이면 null */
export function invitationPreviewUrl(meeting: MeetingDraft, options?: Partial<InviteOptions>): string | null {
  return drawInvitation(meeting, options)?.toDataURL('image/png') ?? null;
}

/**
 * 휴대폰·태블릿인지. 이때만 공유 창을 쓴다.
 * PC(Windows 크롬 등)도 공유 창을 띄울 수 있지만, 그 창의 '복사'는 파일로 복사돼서
 * 카톡 PC판 등에 붙여넣기가 잘 안 된다. PC는 내려받기·이미지 복사가 낫다.
 */
export function prefersShareSheet(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData?.mobile) return true;
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // 아이패드(데스크톱 모드)
}

/** 이미지를 클립보드에 복사할 수 있는 브라우저인지 (https 또는 localhost 에서만 가능) */
export function canCopyInvitationImage(): boolean {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof ClipboardItem !== 'undefined'
    && typeof navigator.clipboard?.write === 'function';
}

/**
 * 초대장 이미지를 클립보드에 복사한다. 카톡·디스코드 대화창에 Ctrl+V(길게 눌러 붙여넣기)로 바로 보낼 수 있다.
 * 이미지 만들기를 기다린 뒤 write 하면 사파리가 '사용자 동작이 아니다'로 막기 때문에,
 * 완성될 이미지(Promise)를 ClipboardItem 에 바로 넘긴다.
 */
export async function copyInvitationPng(
  meeting: MeetingDraft,
  options?: Partial<InviteOptions>
): Promise<'copied' | 'unsupported' | 'failed'> {
  if (!canCopyInvitationImage()) return 'unsupported';
  try {
    const png = generateInvitationPng(meeting, options).then((blob) => {
      if (!blob) throw new Error('invitation unavailable');
      return blob;
    });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** 저장할 파일 이름: "약속이름_초대장.png" / 세로형은 "_세로" */
function invitationFileName(meeting: MeetingDraft, options?: Partial<InviteOptions>): string {
  const format = normalizeInviteOptions({ ...meeting.invite, ...options }).format;
  const safeTitle = (meeting.title || '약속').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 24) || '약속';
  return `${safeTitle}_초대장${format === 'story' ? '_세로' : ''}.png`;
}

/** 휴대폰은 공유 창(안 되면 내려받기), PC는 바로 PNG 내려받기 */
export async function shareOrDownloadInvitationPng(
  meeting: MeetingDraft,
  options?: Partial<InviteOptions>
): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  const blob = await generateInvitationPng(meeting, options);
  if (!blob) return 'failed';
  const fileName = invitationFileName(meeting, options);

  try {
    if (prefersShareSheet() && typeof navigator.share === 'function' && typeof File !== 'undefined') {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: `[MeetPoint · ${SHARE_STATUS_LABEL.final}] ${meeting.title || '약속 초대장'}`, files: [file] });
        return 'shared';
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
  }

  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
