/**
 * 사용자 친화적 인사이트·카운트다운·출발 시각 계산 순수 함수.
 * 외부 API나 브라우저 의존성 없이 실측 경로·일시 데이터만으로 계산한다.
 */
import type { CandidateResult, RouteResult } from '../../lib/meetpoint/types';
import { balanceScore, minutesText } from './display';
import type { MeetingDraft, MeetingParticipant } from './model';
import { parseSchedule } from './share';

export type CountdownInfo = {
  label: string;        // 예: 'D-5', '오늘', '3시간 후', '지난 약속'
  detail: string;       // 예: '5일 남았어요', '오늘 오후 7:00'
  urgency: 'today' | 'soon' | 'upcoming' | 'past';
};

/** 약속 일시까지 남은 기간/시간을 사람이 읽기 좋은 카운트다운 배지로 변환한다. */
export function meetingCountdown(scheduledAt: string | undefined, now: Date): CountdownInfo | null {
  const s = parseSchedule(scheduledAt);
  if (!s) return null;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetDayStart = new Date(s.year, s.month - 1, s.day).getTime();
  const diffDays = Math.round((targetDayStart - todayStart) / 86_400_000);

  if (s.hour !== undefined) {
    const targetMs = new Date(s.year, s.month - 1, s.day, s.hour, s.minute ?? 0).getTime();
    const diffMins = Math.round((targetMs - now.getTime()) / 60_000);
    if (diffMins < -30) {
      return { label: '지난 약속', detail: '이미 지난 일정이에요', urgency: 'past' };
    }
    if (diffMins <= 30) {
      return { label: '곧 시작', detail: '지금 출발할 시간이에요', urgency: 'today' };
    }
    if (diffDays === 0) {
      const h = Math.floor(diffMins / 60);
      const m = diffMins % 60;
      const label = h > 0 ? (m > 0 ? `${h}시간 ${m}분 후` : `${h}시간 후`) : `${m}분 후`;
      return { label, detail: '오늘 만나는 약속이에요', urgency: 'today' };
    }
  }

  if (diffDays < 0) {
    return { label: '지난 약속', detail: `${Math.abs(diffDays)}일 지났어요`, urgency: 'past' };
  }
  if (diffDays === 0) {
    return { label: 'D-Day', detail: '오늘 만나는 약속이에요', urgency: 'today' };
  }
  if (diffDays === 1) {
    return { label: '내일', detail: '내일 만나는 약속이에요', urgency: 'soon' };
  }
  if (diffDays <= 7) {
    return { label: `D-${diffDays}`, detail: `${diffDays}일 남았어요`, urgency: 'soon' };
  }
  return { label: `D-${diffDays}`, detail: `${diffDays}일 남았어요`, urgency: 'upcoming' };
}

export type DepartureItem = {
  participant: MeetingParticipant;
  durationMinutes: number;
  distanceMeters: number;
  leaveTimeText: string;   // 예: '오후 6:21'
  leaveOffsetMinutes: number; // 약속 시각 기준 몇 분 전 출발인지 (duration + buffer)
  isEarliest: boolean;
  isLatest: boolean;
  routeUrl?: string;
};

function formatKoreanClock(totalMinutesInDay: number): string {
  const normalized = ((totalMinutesInDay % 1440) + 1440) % 1440;
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const half = hour < 12 ? '오전' : '오후';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${half} ${hour12}:${String(minute).padStart(2, '0')}`;
}

/**
 * 약속 시각이 정해져 있을 때, 참가자별 '집에서 나가야 할 권장 출발 시각'을 계산한다.
 * 가장 먼저 출발해야 하는 사람(가장 오래 걸리는 사람)부터 정렬한다.
 */
export function buildDeparturePlan(
  people: MeetingParticipant[],
  routes: RouteResult[],
  scheduledAt: string | undefined,
  bufferMinutes = 5
): DepartureItem[] {
  const s = parseSchedule(scheduledAt);
  if (!s || s.hour === undefined) return [];

  const targetClockMinutes = s.hour * 60 + (s.minute ?? 0);
  const items: Omit<DepartureItem, 'isEarliest' | 'isLatest'>[] = [];

  for (const participant of people) {
    const route = routes.find((r) => r.participantId === participant.id);
    if (!route || route.status !== 'ok') continue;
    const travel = Math.max(1, Math.round(route.durationMinutes));
    const offset = travel + Math.max(0, bufferMinutes);
    items.push({
      participant,
      durationMinutes: route.durationMinutes,
      distanceMeters: route.distanceMeters,
      leaveTimeText: formatKoreanClock(targetClockMinutes - offset),
      leaveOffsetMinutes: offset,
      routeUrl: route.url,
    });
  }

  if (!items.length) return [];
  items.sort((a, b) => b.leaveOffsetMinutes - a.leaveOffsetMinutes);

  const maxOffset = items[0].leaveOffsetMinutes;
  const minOffset = items[items.length - 1].leaveOffsetMinutes;
  return items.map((item) => ({
    ...item,
    isEarliest: items.length > 1 && item.leaveOffsetMinutes === maxOffset,
    isLatest: items.length > 1 && item.leaveOffsetMinutes === minOffset && maxOffset !== minOffset,
  }));
}

/**
 * 딱딱한 지표 대신 사람이 1초 만에 납득하는 Toss 스타일 공정성 한 줄 요약 문구.
 */
export function buildFairnessInsight(
  people: MeetingParticipant[],
  routes: RouteResult[]
): string | null {
  const ok = people
    .map((person) => {
      const route = routes.find((r) => r.participantId === person.id);
      return route && route.status === 'ok'
        ? { name: person.name, minutes: route.durationMinutes }
        : null;
    })
    .filter((item): item is { name: string; minutes: number } => item !== null);

  if (ok.length < 2) return null;
  ok.sort((a, b) => a.minutes - b.minutes);
  const fastest = ok[0];
  const slowest = ok[ok.length - 1];
  const gap = Math.round(slowest.minutes - fastest.minutes);

  if (gap <= 3) {
    return `${fastest.name}님(${minutesText(fastest.minutes)})부터 ${slowest.name}님(${minutesText(slowest.minutes)})까지 거의 똑같이 걸려요.`;
  }
  if (gap <= 10) {
    return `가장 먼 ${slowest.name}님(${minutesText(slowest.minutes)})과 가장 가까운 ${fastest.name}님(${minutesText(fastest.minutes)}) 차이가 ${gap}분으로 아주 고른 편이에요.`;
  }
  return `가장 먼 ${slowest.name}님(${minutesText(slowest.minutes)})과 ${fastest.name}님(${minutesText(fastest.minutes)})의 이동 차이는 ${gap}분이에요.`;
}

export type CandidateTag = '최단 최대시간' | '최소 편차' | '최고 균형';

/** 후보 순위 목록에서 각 후보가 강점을 갖는 핵심 배지를 부여한다. */
export function candidateStrengthTags(ranked: CandidateResult[]): Map<string, CandidateTag[]> {
  const map = new Map<string, CandidateTag[]>();
  const valid = ranked.filter((item) => item.metrics !== null);
  if (valid.length < 2) return map;

  const minMax = Math.min(...valid.map((item) => item.metrics!.maxMinutes));
  const minGap = Math.min(...valid.map((item) => item.metrics!.gapMinutes));
  const maxBalance = Math.max(...valid.map((item) => balanceScore(item.metrics!)));

  for (const item of valid) {
    const tags: CandidateTag[] = [];
    const m = item.metrics!;
    if (Math.abs(m.maxMinutes - minMax) < 0.5) tags.push('최단 최대시간');
    if (Math.abs(m.gapMinutes - minGap) < 0.5) tags.push('최소 편차');
    if (balanceScore(m) === maxBalance && !tags.includes('최소 편차')) tags.push('최고 균형');
    if (tags.length > 0) map.set(item.candidate.id, tags.slice(0, 2));
  }
  return map;
}

/** 홈 Adaptive Hero에 띄울 '가장 가까운 확정 약속'을 고른다. */
export function pickFeaturedConfirmedMeeting(
  meetings: MeetingDraft[],
  now: Date
): MeetingDraft | null {
  const confirmed = meetings.filter((m) => Boolean(m.confirmedAt && m.selectedPlace));
  if (!confirmed.length) return null;

  const withCountdown = confirmed.map((m) => ({
    meeting: m,
    countdown: meetingCountdown(m.scheduledAt, now),
    schedule: parseSchedule(m.scheduledAt),
  }));

  // 1) 아직 지나지 않은 일정이 있는 확정 약속 중 가장 임박한 약속
  const upcoming = withCountdown
    .filter((x) => x.schedule && x.countdown?.urgency !== 'past')
    .sort((a, b) => {
      const ta = new Date(
        a.schedule!.year,
        a.schedule!.month - 1,
        a.schedule!.day,
        a.schedule!.hour ?? 23,
        a.schedule!.minute ?? 59
      ).getTime();
      const tb = new Date(
        b.schedule!.year,
        b.schedule!.month - 1,
        b.schedule!.day,
        b.schedule!.hour ?? 23,
        b.schedule!.minute ?? 59
      ).getTime();
      return ta - tb;
    });
  if (upcoming.length > 0) return upcoming[0].meeting;

  // 2) 일시가 미정이거나 모두 지난 경우 최근 확정된 약속
  return [...confirmed].sort((a, b) => (b.confirmedAt ?? '').localeCompare(a.confirmedAt ?? ''))[0];
}
