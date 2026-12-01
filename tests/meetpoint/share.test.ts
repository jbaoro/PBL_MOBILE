import assert from 'node:assert/strict';
import test from 'node:test';
import type { MeetingDraft } from '../../features/meeting/model';
import {
  buildIcs,
  buildShareText,
  compactScheduleText,
  foldIcsLine,
  icsFileName,
  kakaoMapLink,
  kakaoPinLink,
  kakaoRouteLink,
  naverMapLink,
  parseSchedule,
  scheduleText,
} from '../../features/meeting/share';

const origin = (name: string, lat: number, lng: number) => ({ id: `o:${name}`, name, address: `${name} 비공개 주소`, lat, lng });
const place = { id: 'kakao:1', name: '평양면옥, 본점', address: '서울 강남구 테헤란로 101', lat: 37.5006, lng: 127.0364,
  category: '음식점 > 한식', phone: '02-555-0000', url: 'https://place.map.kakao.com/123' };
const meeting: MeetingDraft = {
  id: 'm1', title: '동기 모임; 송년회', scheduledAt: '2026-12-05T19:00', createdAt: '', updatedAt: '',
  participants: [
    { id: 'A', name: '지수', origin: origin('강남역', 37.49, 127.02), transport: 'transit' },
    { id: 'B', name: '민호', origin: origin('홍대입구역', 37.55, 126.92), transport: 'car' },
  ],
  selectedPlace: place,
  placeRoutes: {
    candidate: place, metrics: { maxMinutes: 21.7, gapMinutes: 9.3, averageMinutes: 17 },
    routes: [
      { status: 'ok', participantId: 'A', destinationId: 'kakao:1', transport: 'transit', durationMinutes: 12.4, distanceMeters: 1, fetchedAt: '', timeBasis: 'query-time', provider: 'kakao-map' },
      { status: 'ok', participantId: 'B', destinationId: 'kakao:1', transport: 'car', durationMinutes: 21.7, distanceMeters: 1, fetchedAt: '', timeBasis: 'query-time', provider: 'kakao-mobility' },
    ],
  },
  confirmedAt: '2026-11-25T05:00:00Z',
};

test('약속 일시: 시간 있음/날짜만/잘못된 값을 구분한다', () => {
  assert.deepEqual(parseSchedule('2026-12-05T19:00'), { year: 2026, month: 12, day: 5, hour: 19, minute: 0 });
  assert.deepEqual(parseSchedule('2026-12-05'), { year: 2026, month: 12, day: 5 });
  assert.equal(parseSchedule('2026-13-05'), null);
  assert.equal(parseSchedule(undefined), null);
  assert.equal(scheduleText('2026-12-05T19:00'), '2026년 12월 5일 (토) 오후 7:00');
  assert.equal(scheduleText('2026-12-05T00:30'), '2026년 12월 5일 (토) 오전 12:30');
  assert.equal(scheduleText('2026-12-05'), '2026년 12월 5일 (토) · 시간 미정');
  assert.equal(compactScheduleText('2026-12-05T19:00'), '12/5(토) 오후 7:00');
  assert.equal(compactScheduleText('2026-12-05'), '12/5(토)');
});

test('길찾기 링크는 이름,위도,경도 순서이고 이름의 쉼표는 인코딩한다', () => {
  assert.equal(kakaoRouteLink(place), 'https://map.kakao.com/link/to/%ED%8F%89%EC%96%91%EB%A9%B4%EC%98%A5%2C%20%EB%B3%B8%EC%A0%90,37.5006,127.0364');
  assert.equal(
    naverMapLink(place),
    `https://map.naver.com/v5/search/${encodeURIComponent('평양면옥, 본점 서울 강남구')}`
  );
});

test('공유 글에는 장소·일시·이동시간이 들어가고 출발지 주소는 들어가지 않는다', () => {
  const text = buildShareText(meeting);
  assert.ok(text.startsWith('[MeetPoint · 최종 확정] 동기 모임; 송년회'));
  assert.ok(text.includes('일시: 2026년 12월 5일 (토) 오후 7:00'));
  assert.ok(text.includes('장소: 평양면옥, 본점'));
  assert.ok(text.includes('길찾기: https://map.kakao.com/link/to/'));
  assert.ok(text.includes('- 지수(대중교통) 12분'));
  assert.ok(text.includes('- 민호(자동차) 22분'));
  assert.ok(text.includes('가장 오래 걸리는 사람 22분 · 차이 9분'));
  assert.ok(!text.includes('비공개 주소'));
  assert.equal(buildShareText({ ...meeting, selectedPlace: undefined }), '');
});

test('캘린더 파일: 한국 시간을 UTC로 바꾸고 특수문자를 이스케이프한다', () => {
  const ics = buildIcs(meeting, new Date('2026-11-25T05:00:00Z'))!;
  assert.ok(ics.includes('DTSTART:20261205T100000Z'));
  assert.ok(ics.includes('DTEND:20261205T120000Z'));
  assert.ok(ics.includes('SUMMARY:동기 모임\\; 송년회'));
  assert.ok(ics.includes('LOCATION:평양면옥\\, 본점\\, 서울 강남구 테헤란로 101'));
  assert.ok(ics.includes('UID:m1@meetpoint'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  // 모든 줄이 75바이트 이하
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('캘린더 파일: 날짜만 있으면 하루 종일, 날짜가 없으면 만들지 않는다', () => {
  const allDay = buildIcs({ ...meeting, scheduledAt: '2026-12-31' }, new Date())!;
  assert.ok(allDay.includes('DTSTART;VALUE=DATE:20261231'));
  assert.ok(allDay.includes('DTEND;VALUE=DATE:20270101'));
  assert.equal(buildIcs({ ...meeting, scheduledAt: undefined }, new Date()), null);
});

test('긴 줄 접기와 파일 이름', () => {
  const folded = foldIcsLine(`DESCRIPTION:${'가'.repeat(60)}`);
  const parts = folded.split('\r\n');
  assert.ok(parts.length > 1 && parts.slice(1).every((part) => part.startsWith(' ')));
  assert.equal(parts.map((part, index) => (index ? part.slice(1) : part)).join(''), `DESCRIPTION:${'가'.repeat(60)}`);
  assert.equal(icsFileName({ ...meeting, title: '송년회/2026: 동기' }), '송년회2026 동기.ics');
});

test('지도 핀 링크는 장소 페이지가 있어도 항상 이름,위도,경도 지도 링크다', () => {
  assert.equal(kakaoPinLink(place), 'https://map.kakao.com/link/map/%ED%8F%89%EC%96%91%EB%A9%B4%EC%98%A5%2C%20%EB%B3%B8%EC%A0%90,37.5006,127.0364');
  assert.equal(kakaoMapLink(place), 'https://place.map.kakao.com/123', '장소 페이지가 있으면 그쪽을 우선');
  const station = { id: 'hub:1', name: '강남역 2호선', address: '서울 강남구', lat: 37.4979, lng: 127.0276 };
  assert.equal(kakaoMapLink(station), kakaoPinLink(station), '장소 페이지가 없으면 핀 링크');
});

test('공유 글 첫 줄로 결정 전/최종 확정을 구분한다', async () => {
  const { shareHeader, buildCandidatePlacesShareText } = await import('../../features/meeting/share');
  assert.deepEqual(shareHeader(meeting, 'final'), ['[MeetPoint · 최종 확정] 동기 모임; 송년회', '최종 약속 장소가 정해졌어요.']);
  assert.deepEqual(shareHeader(meeting, 'draft', '추천 지역 1순위'),
    ['[MeetPoint · 결정 전] 동기 모임; 송년회 - 추천 지역 1순위', '아직 확정 전이에요. 의견을 알려주세요.']);
  const finalText = buildShareText(meeting);
  assert.ok(finalText.startsWith('[MeetPoint · 최종 확정] 동기 모임; 송년회\n최종 약속 장소가 정해졌어요.'));

  const area = { id: 'hub:1', name: '역삼역', address: '서울 강남구', lat: 37.5006, lng: 127.0364 };
  const cafe = { id: 'kakao:2', name: '빈브라더스', address: '서울 강남구 테헤란로 5', lat: 37.501, lng: 127.037, category: '카페 > 커피전문점', distanceMeters: 230 };
  const draft = buildCandidatePlacesShareText(meeting, area, [place, cafe]);
  const lines = draft.split('\n');
  assert.equal(lines[0], '[MeetPoint · 결정 전] 동기 모임; 송년회 - 후보 장소 2곳');
  assert.equal(lines[1], '아직 확정 전이에요. 의견을 알려주세요.');
  assert.ok(draft.includes('만날 지역: 역삼역 근처'));
  assert.ok(draft.includes('1. 평양면옥, 본점 (한식)'));
  assert.ok(draft.includes('2. 빈브라더스 (커피전문점 · 역삼역에서 230m)'));
  assert.ok(draft.includes('지도: https://map.kakao.com/link/map/'));
  assert.ok(draft.endsWith('마음에 드는 곳 번호를 알려주세요.'));
  assert.ok(!draft.includes('비공개 주소'), '참가자 출발지 주소는 넣지 않는다');
  assert.equal(buildCandidatePlacesShareText(meeting, area, []), '');
});

test('지도 링크 좌표의 소수점 꼬리를 정리한다', () => {
  const noisy = { id: 'x', name: '빈브라더스', address: '주소', lat: 37.501799999999996, lng: 127.03640000000001 };
  assert.ok(kakaoPinLink(noisy).endsWith(',37.5018,127.0364'));
  assert.ok(kakaoRouteLink(noisy).endsWith(',37.5018,127.0364'));
});
