import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeparturePlan,
  buildFairnessInsight,
  candidateStrengthTags,
  meetingCountdown,
  pickFeaturedConfirmedMeeting,
} from '../../features/meeting/insights';
import type { MeetingDraft, MeetingParticipant } from '../../features/meeting/model';
import type { CandidateResult, RouteResult } from '../../lib/meetpoint/types';

const origin = (name: string) => ({ id: `o:${name}`, name, address: `${name} 주소`, lat: 37.5, lng: 127 });
const people: MeetingParticipant[] = [
  { id: 'p1', name: '민지', origin: origin('홍대입구역'), transport: 'transit' },
  { id: 'p2', name: '서연', origin: origin('사당역'), transport: 'transit' },
];
const routes: RouteResult[] = [
  { status: 'ok', participantId: 'p1', destinationId: 'd1', transport: 'transit', durationMinutes: 34, distanceMeters: 12000, fetchedAt: '', timeBasis: 'query-time', provider: 'kakao-map' },
  { status: 'ok', participantId: 'p2', destinationId: 'd1', transport: 'transit', durationMinutes: 18, distanceMeters: 5200, fetchedAt: '', timeBasis: 'query-time', provider: 'kakao-map' },
];

test('약속 카운트다운: 오늘·내일·D-N·지난 약속을 정확히 구분한다', () => {
  const now = new Date(2026, 10, 30, 12, 0); // 2026-11-30 12:00
  assert.equal(meetingCountdown('2026-11-30T15:30', now)?.label, '3시간 30분 후');
  assert.equal(meetingCountdown('2026-11-30T15:30', now)?.urgency, 'today');
  assert.equal(meetingCountdown('2026-12-01T19:00', now)?.label, '내일');
  assert.equal(meetingCountdown('2026-12-05T19:00', now)?.label, 'D-5');
  assert.equal(meetingCountdown('2026-11-28T19:00', now)?.urgency, 'past');
  assert.equal(meetingCountdown(undefined, now), null);
});

test('출발 시각 계획: 약속 시각에서 이동시간과 여유시간을 빼고 먼저 출발할 순으로 정렬한다', () => {
  const plan = buildDeparturePlan(people, routes, '2026-12-05T19:00', 5);
  assert.equal(plan.length, 2);
  assert.equal(plan[0].participant.name, '민지');
  assert.equal(plan[0].leaveTimeText, '오후 6:21'); // 19:00 - (34 + 5)
  assert.equal(plan[0].isEarliest, true);
  assert.equal(plan[1].participant.name, '서연');
  assert.equal(plan[1].leaveTimeText, '오후 6:37'); // 19:00 - (18 + 5)
  assert.equal(plan[1].isLatest, true);

  // 자정을 거슬러 올라가는 새벽 약속도 정상 포맷
  const midnightPlan = buildDeparturePlan(people, routes, '2026-12-05T00:10', 5);
  assert.equal(midnightPlan[0].leaveTimeText, '오후 11:31');

  // 시간 미정이면 빈 배열
  assert.deepEqual(buildDeparturePlan(people, routes, '2026-12-05', 5), []);
});

test('인간어 공정성 인사이트와 후보 강점 배지를 생성한다', () => {
  const insight = buildFairnessInsight(people, routes);
  assert.ok(insight && insight.includes('민지님(34분)') && insight.includes('서연님(18분)') && insight.includes('16분'));

  const c1: CandidateResult = { candidate: origin('강남역'), routes, metrics: { maxMinutes: 30, gapMinutes: 12, averageMinutes: 24 } };
  const c2: CandidateResult = { candidate: origin('사당역'), routes, metrics: { maxMinutes: 34, gapMinutes: 4, averageMinutes: 32 } };
  const tags = candidateStrengthTags([c1, c2]);
  assert.ok(tags.get(c1.candidate.id)?.includes('최단 최대시간'));
  assert.ok(tags.get(c2.candidate.id)?.includes('최소 편차'));
});

test('홈 피처드 약속 선택: 다가오는 가장 임박한 확정 약속을 우선 고른다', () => {
  const now = new Date(2026, 10, 30, 12, 0);
  const place = { ...origin('강남 식당'), category: '한식' };
  const base = (id: string, scheduledAt?: string, confirmedAt?: string): MeetingDraft => ({
    id, title: id, scheduledAt, confirmedAt,
    participants: people,
    selectedPlace: confirmedAt ? place : undefined,
    createdAt: '', updatedAt: '',
  });
  const picked = pickFeaturedConfirmedMeeting(
    [
      base('draft', '2026-12-01T19:00', undefined),
      base('later', '2026-12-10T19:00', '2026-11-30T01:00:00Z'),
      base('soon', '2026-12-02T19:00', '2026-11-29T01:00:00Z'),
    ],
    now
  );
  assert.equal(picked?.id, 'soon');
});
