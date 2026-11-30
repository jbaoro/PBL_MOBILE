'use client';
/**
 * 참가자별 권장 출발 시각 타임라인 (Apple Invites × Citymapper 패턴)
 * - 약속 시각(scheduledAt)과 실측 이동시간을 바탕으로 각자 집에서 나가야 할 시각을 계산
 * - 여유시간 버퍼(0분 · 5분 · 10분) 1탭 전환 지원
 * - 가장 먼저 출발해야 하는 사람부터 정렬해 마지막 '전원 동시 도착' 노드로 시각적 연결
 */
import React, { useMemo, useState } from 'react';
import { IconClock, IconExternalLink, IconStarPin } from '@/app/components/Icons';
import { AvatarInitial, TransportIcon } from '@/components/meeting/ParticipantBits';
import styles from '@/components/meeting/meeting.module.css';
import { minutesText } from '@/features/meeting/display';
import { buildDeparturePlan } from '@/features/meeting/insights';
import type { MeetingParticipant } from '@/features/meeting/model';
import { parseSchedule } from '@/features/meeting/share';
import { haptic } from '@/lib/platform/haptics';
import type { RouteResult } from '@/lib/meetpoint/types';

const BUFFER_OPTIONS = [0, 5, 10] as const;

function targetClockText(scheduledAt?: string): string | null {
  const s = parseSchedule(scheduledAt);
  if (!s || s.hour === undefined) return null;
  const half = s.hour < 12 ? '오전' : '오후';
  const hour12 = s.hour % 12 === 0 ? 12 : s.hour % 12;
  return `${half} ${hour12}:${String(s.minute ?? 0).padStart(2, '0')}`;
}

export const DepartureTimeline = React.memo(function DepartureTimeline({
  people,
  routes,
  scheduledAt,
  destinationName,
  onSelectPerson,
  focusedPersonId,
}: {
  people: MeetingParticipant[];
  routes: RouteResult[];
  scheduledAt?: string;
  destinationName: string;
  onSelectPerson?: (personId: string) => void;
  focusedPersonId?: string | null;
}) {
  const [buffer, setBuffer] = useState<number>(5);
  const arriveClock = targetClockText(scheduledAt);

  const plan = useMemo(
    () => buildDeparturePlan(people, routes, scheduledAt, buffer),
    [people, routes, scheduledAt, buffer]
  );

  if (!arriveClock || plan.length === 0) return null;

  return (
    <section className={styles.detail} aria-labelledby="departure-timeline-title">
      <div className={styles.departHead}>
        <div>
          <h3 id="departure-timeline-title" style={{ marginBottom: 2 }}>
            언제 집에서 나가면 될까요?
          </h3>
          <p className={styles.departSub}>
            <IconClock size={12} color="var(--primary)" />
            <span>
              {buffer === 0
                ? `${arriveClock} 정시 도착 기준`
                : `${arriveClock} 기준 · 여유 ${buffer}분`}
            </span>
          </p>
        </div>

        <div className={styles.bufferPills} role="group" aria-label="도착 여유시간 선택">
          {BUFFER_OPTIONS.map((mins) => (
            <button
              key={mins}
              type="button"
              className={styles.bufferPill}
              aria-pressed={buffer === mins}
              onClick={() => {
                haptic('light');
                setBuffer(mins);
              }}
            >
              {mins === 0 ? '정시' : `+${mins}분`}
            </button>
          ))}
        </div>
      </div>

      <ol className={styles.timelineList}>
        {plan.map((item) => {
          const active = focusedPersonId === item.participant.id;
          return (
            <li
              key={item.participant.id}
              className={`${styles.timelineItem} ${active ? styles.timelineItemActive : ''}`}
            >
              <div className={styles.timelineRail} aria-hidden="true">
                <span className={styles.timelineNode} />
                <span className={styles.timelineLine} />
              </div>

              <div
                className={styles.timelineCard}
                onClick={
                  onSelectPerson
                    ? () => {
                        haptic('light');
                        onSelectPerson(item.participant.id);
                      }
                    : undefined
                }
                role={onSelectPerson ? 'button' : undefined}
                tabIndex={onSelectPerson ? 0 : undefined}
                onKeyDown={
                  onSelectPerson
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectPerson(item.participant.id);
                        }
                      }
                    : undefined
                }
              >
                <div className={styles.timelineLeft}>
                  <AvatarInitial name={item.participant.name} color={item.participant.color} size={32} />
                  <div className={styles.timelineMeta}>
                    <div className={styles.timelineNameRow}>
                      <strong>{item.participant.name}</strong>
                      <span className={styles.timeMode}>
                        <TransportIcon transport={item.participant.transport} size={11} />
                      </span>
                      {item.isEarliest && <span className={styles.tagEarliest}>첫 출발</span>}
                    </div>
                    <span className={styles.timelineOrigin}>
                      {item.participant.origin.name} · 약 {minutesText(item.durationMinutes)} 소요
                    </span>
                  </div>
                </div>

                <div className={styles.timelineRight}>
                  <strong className={styles.leaveClock}>{item.leaveTimeText}</strong>
                  <span className={styles.leaveHint}>출발 추천</span>
                  {item.routeUrl && (
                    <a
                      href={item.routeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.timelineRouteLink}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`${item.participant.name} 상세 경로`}
                    >
                      <span>경로</span>
                      <IconExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>
            </li>
          );
        })}

        <li className={styles.timelineGoal}>
          <div className={styles.timelineRail} aria-hidden="true">
            <span className={styles.timelineGoalDot}>
              <IconStarPin size={13} color="#fef08a" starColor="#047857" />
            </span>
          </div>
          <div className={styles.timelineGoalCard}>
            <div>
              <strong>{destinationName}</strong>
              <span>모두 동시에 만나요</span>
            </div>
            <b className={styles.timelineGoalClock}>{arriveClock}</b>
          </div>
        </li>
      </ol>
    </section>
  );
});
