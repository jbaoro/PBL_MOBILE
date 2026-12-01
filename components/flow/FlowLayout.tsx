'use client';
/**
 * 모든 단계 화면의 공통 틀: 상단 바(뒤로가기·제목·진행 배지·GPU 진행 막대) / 내용 / 하단 고정 버튼 영역.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconBrandPin, IconCheck } from '@/app/components/Icons';
import {
  FLOW_STEPS,
  blockingStep,
  meetingPath,
  stepNumber,
  type FlowStep,
  type MeetingDraft,
} from '@/features/meeting/model';
import styles from './FlowLayout.module.css';

const STEP_SHORT_LABEL: Record<FlowStep, string> = {
  info: '정보',
  participants: '참가자',
  recommend: '추천',
  places: '장소',
  place: '확인',
  done: '확정',
};

type Props = {
  title: string;
  brand?: boolean;              // 홈 화면에서 로고 아이콘과 함께 강조 표시
  backHref?: string;            // 없으면 뒤로가기 버튼을 숨긴다
  backLabel?: string;
  step?: { current: number; total: number };
  stepNav?: { meeting: MeetingDraft; current: FlowStep }; // 완료된 단계로 1탭 이동하는 스텝퍼
  action?: ReactNode;           // 상단 바 오른쪽 버튼
  bottom?: ReactNode;           // 하단 고정 영역 (주 버튼 등)
  children: ReactNode;
};

export default function FlowLayout({
  title,
  brand = false,
  backHref,
  backLabel = '이전 화면',
  step,
  stepNav,
  action,
  bottom,
  children,
}: Props) {
  const ratio = step ? Math.max(0, Math.min(1, step.current / step.total)) : 0;
  const activeIndex = stepNav ? stepNumber(stepNav.current) : step?.current ?? 0;

  return (
    <div className={styles.screen} data-flow-screen="true">
      <header className={styles.header}>
        <div className={brand ? styles.headerInnerBrand : styles.headerInner}>
          <div className={styles.headerSide}>
            {backHref ? (
              <Link href={backHref} className={styles.iconButton} aria-label={backLabel}>
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </Link>
            ) : brand ? (
              <h1 className={styles.brandMark}>
                <IconBrandPin size={22} color="var(--primary)" />
                <span>{title}</span>
              </h1>
            ) : null}
          </div>

          {!brand && <h1 className={styles.title}>{title}</h1>}

          <div className={`${styles.headerSide} ${styles.headerRight}`}>
            {action}
            {!action && step && !stepNav && (
              <span className={styles.stepPill} aria-hidden="true">
                {step.current}/{step.total}
              </span>
            )}
          </div>
        </div>

        {step && (
          <div
            className={styles.progress}
            role="progressbar"
            aria-label="진행 단계"
            aria-valuemin={1}
            aria-valuemax={step.total}
            aria-valuenow={step.current}
            aria-valuetext={`${step.total}단계 중 ${step.current}단계`}
          >
            <span style={{ transform: `scaleX(${ratio})` }} />
          </div>
        )}

        {stepNav && (
          <nav className={styles.stepTrail} aria-label="약속 진행 단계 이동">
            {FLOW_STEPS.map((s) => {
              const num = stepNumber(s);
              const isCurrent = s === stepNav.current;
              const unlocked = blockingStep(stepNav.meeting, s) === null;
              const isDone = unlocked && num < activeIndex;
              if (isCurrent) {
                return (
                  <span key={s} className={`${styles.stepCrumb} ${styles.stepCrumbActive}`} aria-current="step">
                    <span className={styles.stepDot}>{num}</span>
                    <span>{STEP_SHORT_LABEL[s]}</span>
                  </span>
                );
              }
              if (unlocked) {
                return (
                  <Link
                    key={s}
                    href={meetingPath(stepNav.meeting.id, s)}
                    className={`${styles.stepCrumb} ${styles.stepCrumbUnlocked}`}
                  >
                    <span className={`${styles.stepDot} ${isDone ? styles.stepDotDone : ''}`}>
                      {isDone ? <IconCheck size={9} color="#ffffff" /> : num}
                    </span>
                    <span>{STEP_SHORT_LABEL[s]}</span>
                  </Link>
                );
              }
              return (
                <span key={s} className={`${styles.stepCrumb} ${styles.stepCrumbLocked}`} aria-disabled="true">
                  <span className={styles.stepDot}>{num}</span>
                  <span>{STEP_SHORT_LABEL[s]}</span>
                </span>
              );
            })}
          </nav>
        )}
      </header>

      <main className={styles.content}>{children}</main>

      {bottom && <footer className={styles.bottom}>{bottom}</footer>}
    </div>
  );
}

/** 약속을 불러오거나 다른 단계로 이동하는 동안 보여주는 로딩 화면 */
export function FlowLoading({ title = '불러오는 중' }: { title?: string }) {
  return (
    <FlowLayout title={title}>
      <div className={styles.loading} role="status">
        <span className={styles.spinner} aria-hidden="true" />
        <p>잠시만 기다려 주세요…</p>
      </div>
    </FlowLayout>
  );
}

export { styles as flowStyles };
