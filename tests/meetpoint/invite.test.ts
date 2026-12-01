import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_INVITE_OPTIONS, INVITE_MEMO_MAX, INVITE_THEMES, inviteTheme, normalizeInviteOptions } from '../../features/meeting/invite';
import * as model from '../../features/meeting/model';

test('초대장 설정: 모르는 값은 기본값으로, 한마디는 한 줄·40자로 맞춘다', () => {
  assert.deepEqual(normalizeInviteOptions(undefined), DEFAULT_INVITE_OPTIONS);
  assert.deepEqual(normalizeInviteOptions({ theme: 'nope', showMap: 'yes', format: 'poster' }), DEFAULT_INVITE_OPTIONS);
  const long = '늦으면\n커피   쏘기! '.repeat(10);
  const memo = normalizeInviteOptions({ memo: long }).memo;
  assert.equal(Array.from(memo).length, INVITE_MEMO_MAX);
  assert.ok(!memo.includes('\n') && !memo.includes('  '));
  assert.deepEqual(normalizeInviteOptions({ theme: 'birthday', memo: ' 생일 축하해 ', showMap: false, format: 'story' }),
    { theme: 'birthday', memo: '생일 축하해', showMap: false, format: 'story' });
});

test('테마 목록: 8가지, id 중복 없음, 모르는 id는 기본 테마', () => {
  assert.equal(INVITE_THEMES.length, 8);
  assert.equal(new Set(INVITE_THEMES.map((t) => t.id)).size, 8);
  assert.equal(inviteTheme('winter').label, '겨울');
  assert.equal(inviteTheme(undefined).id, 'basic');
});

test('꾸미기 설정은 저장되고 다른 단계 결과를 지우지 않으며, 저장 데이터에서 복원된다', () => {
  let m = model.updateInfo(model.createMeeting('m1', 't0'), { title: '모임' }, 't0');
  m = { ...m, confirmedAt: 't1' };
  m = model.setInviteOptions(m, { theme: 'yearend', memo: '드레스코드 빨강' }, 't2');
  m = model.setInviteOptions(m, { format: 'story' }, 't3');
  assert.deepEqual(m.invite, { theme: 'yearend', memo: '드레스코드 빨강', showMap: true, format: 'story' });
  assert.equal(m.confirmedAt, 't1');
  const restored = model.parseStoredMeetings(JSON.parse(model.serializeMeetings([{ ...m, invite: { theme: 'x', memo: 3 } as never }])));
  assert.deepEqual(restored[0].invite, DEFAULT_INVITE_OPTIONS);
});
