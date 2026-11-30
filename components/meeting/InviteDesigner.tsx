'use client';
/**
 * 초대장 꾸미기 패널 (6단계 약속 확정 화면에서 사용)
 *
 * - 실시간 미리보기: 설정을 바꿀 때마다 실제로 저장될 이미지와 같은 그림을 보여준다.
 * - 형식(카드형/세로형 스토리), 테마 8종, 한마디(40자), 위치 관계 그림 켜기·끄기
 * - 설정은 약속에 저장되어 다음에 열어도 유지된다. (meetingActions.setInvite)
 * - 이미지 복사: 클립보드에 그림으로 복사 → 카톡·디스코드 대화창에 바로 붙여넣기
 * - 저장·공유: 휴대폰은 공유 창으로 이미지 전달(안 되면 내려받기), PC는 PNG 내려받기
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconCopy, IconDownload, IconShare } from '@/app/components/Icons';
import { flowStyles } from '@/components/flow/FlowLayout';
import styles from '@/components/meeting/meeting.module.css';
import { INVITE_MEMO_MAX, INVITE_THEMES, normalizeInviteOptions, type InviteFormat } from '@/features/meeting/invite';
import type { MeetingDraft } from '@/features/meeting/model';
import { meetingActions } from '@/features/meeting/store';
import { haptic } from '@/lib/platform/haptics';
import {
  canCopyInvitationImage,
  copyInvitationPng,
  invitationPreviewUrl,
  prefersShareSheet,
  shareOrDownloadInvitationPng,
} from '@/lib/platform/invite-card';

type Props = {
  meeting: MeetingDraft;
  onNotify: (message: string) => void;
};

const FORMATS: { value: InviteFormat; label: string; hint: string }[] = [
  { value: 'card', label: '카드형', hint: '단톡방용' },
  { value: 'story', label: '세로형', hint: '스토리 9:16' },
];

export default function InviteDesigner({ meeting, onNotify }: Props) {
  const options = useMemo(() => normalizeInviteOptions(meeting.invite), [meeting.invite]);
  const [memo, setMemo] = useState(options.memo); // 입력 중 글자 (띄어쓰기를 바로 지우지 않도록 따로 둔다)
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'copy' | null>(null);
  // 패널은 버튼을 눌러야 열리므로(서버 렌더 없음) 처음 그릴 때 바로 판단해도 된다.
  const [mobile] = useState(prefersShareSheet);
  const [copySupported] = useState(canCopyInvitationImage);
  const memoTimer = useRef<ReturnType<typeof setTimeout>>();

  // 저장된 설정·약속 내용이 바뀌면 미리보기를 다시 그린다. (그리기는 수십 ms 라 바로 해도 충분)
  useEffect(() => {
    setPreview(invitationPreviewUrl(meeting, options));
  }, [meeting, options]);
  useEffect(() => () => clearTimeout(memoTimer.current), []);

  function update(next: Parameters<typeof meetingActions.setInvite>[1]) {
    haptic('light');
    meetingActions.setInvite(meeting.id, next);
  }

  /** 한마디: 입력을 잠시 멈추면 저장 (글자마다 저장·다시 그리기를 하지 않도록) */
  function changeMemo(value: string) {
    setMemo(value);
    clearTimeout(memoTimer.current);
    memoTimer.current = setTimeout(() => meetingActions.setInvite(meeting.id, { memo: value }), 350);
  }

  /** 입력 중이던 한마디까지 저장해 두고 진동 */
  function flushMemo() {
    clearTimeout(memoTimer.current);
    meetingActions.setInvite(meeting.id, { memo });
    haptic('medium');
  }

  async function save() {
    if (busy) return;
    flushMemo();
    setBusy('save');
    try {
      const outcome = await shareOrDownloadInvitationPng(meeting, { ...options, memo });
      if (outcome === 'downloaded') onNotify('초대장 이미지(PNG)를 내려받았어요. 단톡방에 올려 보세요.');
      else if (outcome === 'failed') onNotify('초대장 이미지를 만들지 못했어요.');
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (busy) return;
    flushMemo();
    setBusy('copy');
    try {
      const outcome = await copyInvitationPng(meeting, { ...options, memo });
      if (outcome === 'copied') {
        onNotify(mobile
          ? '초대장 이미지를 복사했어요. 대화창을 길게 눌러 붙여넣으세요.'
          : '초대장 이미지를 복사했어요. 카톡 대화창에 Ctrl+V 로 붙여넣으세요.');
      } else {
        onNotify('이 브라우저에서는 이미지 복사가 안 돼요. 저장 버튼으로 내려받아 주세요.');
      }
    } finally {
      setBusy(null);
    }
  }

  const memoLength = Array.from(memo).length;

  return (
    <section className={styles.inviteDesigner} aria-labelledby="invite-designer-title">
      <h3 id="invite-designer-title">초대장 꾸미기</h3>

      <div className={`${styles.invitePreview} ${options.format === 'story' ? styles.invitePreviewStory : ''}`}>
        {preview
          // eslint-disable-next-line @next/next/no-img-element -- 캔버스로 만든 data URL 미리보기라 next/image 를 쓸 수 없다
          ? <img src={preview} alt={`${meeting.title || '약속'} 초대장 미리보기`} />
          : <p>미리보기를 만들 수 없어요.</p>}
      </div>

      <div className={styles.inviteField}>
        <span className={styles.label}>형식</span>
        <div className={styles.segment2} role="group" aria-label="초대장 형식">
          {FORMATS.map((item) => (
            <button key={item.value} type="button" aria-pressed={options.format === item.value}
              className={styles.segmentOption} onClick={() => update({ format: item.value })}>
              {item.label}
              <small>{item.hint}</small>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.inviteField}>
        <span className={styles.label}>테마</span>
        <div className={styles.themeGrid} role="group" aria-label="초대장 테마">
          {INVITE_THEMES.map((theme) => (
            <button key={theme.id} type="button" aria-pressed={options.theme === theme.id}
              className={styles.themeChip} onClick={() => update({ theme: theme.id })}>
              <span className={styles.themeSwatch} aria-hidden="true"
                style={{ background: `linear-gradient(135deg, ${theme.header[0]}, ${theme.header[1]})` }} />
              {theme.label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.inviteField}>
        <label className={styles.label} htmlFor="invite-memo">
          한마디<span className={styles.optional}>선택 · {memoLength}/{INVITE_MEMO_MAX}</span>
        </label>
        <input id="invite-memo" className="form-input" value={memo} maxLength={INVITE_MEMO_MAX * 2}
          placeholder="예: 늦으면 커피 쏘기! / 드레스코드는 빨강"
          onChange={(event) => changeMemo(Array.from(event.target.value).slice(0, INVITE_MEMO_MAX).join(''))} />
      </div>

      <label className={styles.inviteToggle}>
        <input type="checkbox" checked={options.showMap} onChange={(event) => update({ showMap: event.target.checked })} />
        <span>
          위치 관계 그림 넣기
          <small>출발지(이름 첫 글자)와 약속 장소를 점선으로 이어 보여줘요. 주소는 넣지 않아요.</small>
        </span>
      </label>

      <div className={styles.inviteActions}>
        {copySupported && (
          <button type="button" className={flowStyles.secondary} disabled={busy !== null || !preview} onClick={() => void copy()}>
            <IconCopy size={16} />
            <span>{busy === 'copy' ? '복사하는 중…' : '이미지 복사'}</span>
          </button>
        )}
        <button type="button" className={flowStyles.primary} disabled={busy !== null || !preview} onClick={() => void save()}>
          {mobile ? <IconShare size={16} color="#ffffff" /> : <IconDownload size={16} color="#ffffff" />}
          <span>{busy === 'save' ? '초대장 만드는 중…' : mobile ? '이미지 공유' : 'PNG 저장'}</span>
        </button>
      </div>
    </section>
  );
}
