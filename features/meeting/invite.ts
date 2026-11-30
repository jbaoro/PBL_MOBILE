/**
 * 초대장 꾸미기 설정: 테마(모임 종류·계절), 한마디 메모, 위치 그림 표시, 형식(카드형·세로형).
 * 순수 데이터와 검증 함수만 둔다. 실제 그리기는 lib/platform/invite-card.ts 가 한다.
 * 설정은 약속(MeetingDraft.invite)에 저장되어 다음에 열어도 그대로 유지된다.
 */

export type InviteThemeId = 'basic' | 'yearend' | 'birthday' | 'dinner' | 'spring' | 'summer' | 'autumn' | 'winter';
export type InvitePattern = 'glow' | 'stars' | 'confetti' | 'stripes' | 'petals' | 'waves' | 'leaves' | 'snow';
/** card: 단톡방용 카드(가로 440 기준) / story: 인스타 스토리 비율 세로형(1080×1920) */
export type InviteFormat = 'card' | 'story';

export type InviteTheme = {
  id: InviteThemeId;
  label: string;
  header: [string, string];     // 머리 부분 그라데이션
  background: [string, string]; // 카드 바깥(세로형은 전체) 배경
  accent: string;               // 강조색 (분류 칩·지도 핀·한마디 테두리)
  soft: string;                 // 강조색의 연한 배경
  pattern: InvitePattern;       // 머리 부분 장식 무늬
};

export const INVITE_THEMES: InviteTheme[] = [
  { id: 'basic', label: '기본', header: ['#2563eb', '#1d4ed8'], background: ['#eef4ff', '#f8fafc'], accent: '#2563eb', soft: '#eff6ff', pattern: 'glow' },
  { id: 'yearend', label: '송년회', header: ['#1e1b4b', '#3730a3'], background: ['#eef2ff', '#fefce8'], accent: '#ca8a04', soft: '#fef9c3', pattern: 'stars' },
  { id: 'birthday', label: '생일', header: ['#ec4899', '#a855f7'], background: ['#fdf2f8', '#faf5ff'], accent: '#db2777', soft: '#fdf2f8', pattern: 'confetti' },
  { id: 'dinner', label: '회식', header: ['#f97316', '#dc2626'], background: ['#fff7ed', '#fef2f2'], accent: '#ea580c', soft: '#fff7ed', pattern: 'stripes' },
  { id: 'spring', label: '봄', header: ['#34d399', '#059669'], background: ['#ecfdf5', '#fdf2f8'], accent: '#059669', soft: '#ecfdf5', pattern: 'petals' },
  { id: 'summer', label: '여름', header: ['#06b6d4', '#0369a1'], background: ['#ecfeff', '#f0f9ff'], accent: '#0891b2', soft: '#ecfeff', pattern: 'waves' },
  { id: 'autumn', label: '가을', header: ['#f59e0b', '#b45309'], background: ['#fffbeb', '#fff7ed'], accent: '#b45309', soft: '#fffbeb', pattern: 'leaves' },
  { id: 'winter', label: '겨울', header: ['#38bdf8', '#4f46e5'], background: ['#f0f9ff', '#eef2ff'], accent: '#4f46e5', soft: '#eef2ff', pattern: 'snow' },
];

export const INVITE_MEMO_MAX = 40;

export type InviteOptions = {
  theme: InviteThemeId;
  memo: string;        // 한마디 (비어 있으면 표시 안 함)
  showMap: boolean;    // 출발지·장소 위치 관계 그림
  format: InviteFormat;
};

export const DEFAULT_INVITE_OPTIONS: InviteOptions = { theme: 'basic', memo: '', showMap: true, format: 'card' };

export function inviteTheme(id: InviteThemeId | undefined): InviteTheme {
  return INVITE_THEMES.find((theme) => theme.id === id) ?? INVITE_THEMES[0];
}

/** 저장된 값이나 입력값을 안전한 설정으로 맞춘다. 모르는 테마는 기본, 한마디는 줄바꿈 없이 40자까지. */
export function normalizeInviteOptions(value: unknown): InviteOptions {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const theme = INVITE_THEMES.some((item) => item.id === raw.theme) ? (raw.theme as InviteThemeId) : DEFAULT_INVITE_OPTIONS.theme;
  const memo = typeof raw.memo === 'string'
    ? Array.from(raw.memo.replace(/\s+/g, ' ').trim()).slice(0, INVITE_MEMO_MAX).join('')
    : '';
  const showMap = typeof raw.showMap === 'boolean' ? raw.showMap : DEFAULT_INVITE_OPTIONS.showMap;
  const format: InviteFormat = raw.format === 'story' ? 'story' : 'card';
  return { theme, memo, showMap, format };
}
