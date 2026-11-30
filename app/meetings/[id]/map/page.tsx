'use client';
/**
 * 약속장소 전용 지도 확인 화면 (`/meetings/[id]/map`)
 *
 * - 홈 약속 목록, 추천 지역, 장소 확인, 약속 확정 화면의 '약속장소 확인하기'에서 바로 진입
 * - 화면 최상단에 대형 60fps 인터랙티브 지도를 배치해 차별화된 별(★) 마커·애니메이션으로 약속장소를 직관적으로 표시
 * - 참가자 칩 탭 시 지도 위 해당 사람의 경로를 실시간 하이라이트
 * - 하단 고정 CTA로 카카오맵·길찾기·네이버지도 즉시 연결
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  IconClock,
  IconCopy,
  IconExternalLink,
  IconMap,
  IconNavigation,
  IconPhone,
  IconPin,
  IconStarPin,
  IconTarget,
} from '@/app/components/Icons';
import FlowLayout, { FlowLoading, flowStyles } from '@/components/flow/FlowLayout';
import { DepartureTimeline } from '@/components/meeting/DepartureTimeline';
import {
  InteractiveRouteMap,
  type DestinationKind,
} from '@/components/meeting/InteractiveRouteMap';
import { AvatarInitial, TRANSPORT_OPTIONS, TransportIcon } from '@/components/meeting/ParticipantBits';
import styles from '@/components/meeting/meeting.module.css';
import { balanceScore, categoryText, distanceText, minutesText } from '@/features/meeting/display';
import { buildDeparturePlan, buildFairnessInsight } from '@/features/meeting/insights';
import { meetingPath, resumeStep, selectedCandidate } from '@/features/meeting/model';
import {
  kakaoMapLink,
  kakaoRouteLink,
  naverMapLink,
  scheduleText,
} from '@/features/meeting/share';
import { useMeeting } from '@/features/meeting/store';
import { haptic } from '@/lib/platform/haptics';
import { copyText } from '@/lib/platform/share';

type FromSource = 'home' | 'recommend' | 'place' | 'done' | null;

export default function MeetingMapPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { hydrated, meeting } = useMeeting(params.id);
  const [from, setFrom] = useState<FromSource>(null);
  const [focusedPersonId, setFocusedPersonId] = useState<string | null>(null);
  const [activeCandidateId, setActiveCandidateId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('from');
    if (raw === 'home' || raw === 'recommend' || raw === 'place' || raw === 'done') {
      setFrom(raw);
    }
    return () => clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    if (hydrated && !meeting) router.replace('/');
  }, [hydrated, meeting, router]);

  if (!hydrated || !meeting) return <FlowLoading title="약속장소 지도" />;

  const ranked = meeting.recommendation?.ranked ?? [];
  const defaultArea = selectedCandidate(meeting) ?? ranked[0];
  const viewingArea =
    (activeCandidateId ? ranked.find((item) => item.candidate.id === activeCandidateId) : undefined) ??
    defaultArea;

  const hasPlace = Boolean(meeting.selectedPlace);
  const isConfirmed = Boolean(meeting.confirmedAt && meeting.selectedPlace);

  const destination = hasPlace ? meeting.selectedPlace : viewingArea?.candidate;
  const destinationKind: DestinationKind = isConfirmed
    ? 'confirmed'
    : hasPlace
      ? 'place'
      : 'area';
  const destinationBadge = isConfirmed
    ? '확정 약속장소'
    : hasPlace
      ? '선택한 약속장소'
      : viewingArea && ranked.length > 0
        ? `추천 ${ranked.indexOf(viewingArea) + 1}순위`
        : '약속장소';

  const routes = hasPlace ? meeting.placeRoutes?.routes : viewingArea?.routes;
  const metrics = hasPlace ? meeting.placeRoutes?.metrics ?? null : viewingArea?.metrics ?? null;
  const when = scheduleText(meeting.scheduledAt);

  const backHref =
    from === 'home'
      ? '/'
      : from === 'recommend'
        ? meetingPath(meeting.id, 'recommend')
        : from === 'place'
          ? meetingPath(meeting.id, 'place')
          : from === 'done'
            ? meetingPath(meeting.id, 'done')
            : meetingPath(meeting.id, resumeStep(meeting));

  const backLabel =
    from === 'home'
      ? '약속 목록으로'
      : from === 'recommend'
        ? '추천 지역으로'
        : from === 'place'
          ? '장소 확인으로'
          : '약속 상세로';

  function notify(msg: string) {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }

  async function copyAddress() {
    if (!destination) return;
    haptic('light');
    notify((await copyText(destination.address)) ? '주소를 복사했어요.' : '주소를 복사하지 못했어요.');
  }

  const mapUrl = destination ? kakaoMapLink(destination) : undefined;
  const routeUrl = destination ? kakaoRouteLink(destination) : undefined;
  const focusedPerson = focusedPersonId
    ? meeting.participants.find((p) => p.id === focusedPersonId)
    : undefined;
  const focusedRoute = focusedPerson
    ? routes?.find((r) => r.participantId === focusedPerson.id)
    : undefined;
  const focusedDeparture =
    focusedPerson && routes
      ? buildDeparturePlan(meeting.participants, routes, meeting.scheduledAt, 5).find(
          (item) => item.participant.id === focusedPerson.id
        )
      : undefined;
  const insight = routes ? buildFairnessInsight(meeting.participants, routes) : null;

  return (
    <FlowLayout
      title="약속장소 지도"
      backHref={backHref}
      backLabel={backLabel}
      action={
        mapUrl ? (
          <a
            href={mapUrl}
            target="_blank"
            rel="noreferrer"
            className={styles.headerMapLink}
            aria-label="카카오맵 바로가기"
          >
            <span>카카오맵</span>
            <IconExternalLink size={12} />
          </a>
        ) : undefined
      }
      bottom={
        destination && mapUrl && routeUrl ? (
          <>
            <a
              href={routeUrl}
              target="_blank"
              rel="noreferrer"
              className={flowStyles.secondary}
            >
              <IconNavigation size={16} color="var(--primary)" />
              <span>길찾기</span>
            </a>
            <a
              href={mapUrl}
              target="_blank"
              rel="noreferrer"
              className={flowStyles.primary}
            >
              <IconMap size={17} color="#ffffff" />
              <span>카카오맵에서 바로 보기</span>
            </a>
          </>
        ) : (
          <Link href={meetingPath(meeting.id, resumeStep(meeting))} className={flowStyles.primary}>
            약속 이어서 진행하기
          </Link>
        )
      }
    >
      {/* Hero Full-Size Interactive Map */}
      <section className={styles.mapHeroCard} aria-label="약속장소 인터랙티브 지도">
        <div className={styles.mapBannerRow}>
          <span
            className={`${styles.mapKindBadge} ${
              destinationKind === 'confirmed'
                ? styles.mapKindConfirmed
                : destinationKind === 'place'
                  ? styles.mapKindPlace
                  : styles.mapKindArea
            }`}
          >
            <span className={styles.beaconDot} aria-hidden="true" />
            <IconStarPin size={14} />
            <span>{destinationBadge}</span>
          </span>
          <span className={styles.mapMeetingTitle}>{meeting.title || '약속'}</span>
        </div>

        <InteractiveRouteMap
          people={meeting.participants}
          destination={destination}
          destinationKind={destinationKind}
          destinationBadge={destinationBadge}
          destinationMapHref={mapUrl}
          routes={routes}
          candidates={!hasPlace ? ranked : undefined}
          onSelectCandidate={!hasPlace ? setActiveCandidateId : undefined}
          focusedPersonId={focusedPersonId}
          onFocusPersonChange={setFocusedPersonId}
          height={332}
          caption="별(★) 마커가 약속장소예요. 참가자 칩이나 핀을 누르면 해당 경로만 선명하게 확인할 수 있어요."
        />

        {/* Interactive Participant Route Filter Chips */}
        {meeting.participants.length > 0 && (
          <div className={styles.mapChipBar} role="group" aria-label="지도 경로 포커스 선택">
            <button
              type="button"
              className={`${styles.mapFocusChip} ${focusedPersonId === null ? styles.mapFocusChipActive : ''}`}
              aria-pressed={focusedPersonId === null}
              onClick={() => {
                haptic('light');
                setFocusedPersonId(null);
              }}
            >
              <IconTarget size={13} />
              <span>전체 · 약속장소</span>
            </button>

            {meeting.participants.map((person) => {
              const route = routes?.find((r) => r.participantId === person.id);
              const active = focusedPersonId === person.id;
              return (
                <button
                  key={person.id}
                  type="button"
                  className={`${styles.mapFocusChip} ${active ? styles.mapFocusChipActive : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    haptic('light');
                    setFocusedPersonId(active ? null : person.id);
                  }}
                >
                  <AvatarInitial name={person.name} color={person.color} size={18} />
                  <span>{person.name}</span>
                  {route?.status === 'ok' && (
                    <b className={styles.mapChipTime}>{minutesText(route.durationMinutes)}</b>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Focused Participant Personalized Departure Card */}
        {focusedPerson && destination && (
          <div className={styles.focusPersonCard} aria-live="polite">
            <div className={styles.focusPersonTop}>
              <div className={styles.focusPersonWho}>
                <AvatarInitial name={focusedPerson.name} color={focusedPerson.color} size={32} />
                <div>
                  <strong>{focusedPerson.name}님 경로</strong>
                  <p>
                    {focusedPerson.origin.name} → {destination.name}
                  </p>
                </div>
              </div>
              {focusedDeparture && (
                <span className={styles.focusLeaveBadge}>
                  {focusedDeparture.leaveTimeText} 출발
                </span>
              )}
            </div>
            <div className={styles.focusPersonBottom}>
              <span className={styles.focusPersonStat}>
                <TransportIcon transport={focusedPerson.transport} size={13} />
                <span>
                  {TRANSPORT_OPTIONS.find((t) => t.value === focusedPerson.transport)?.label}
                </span>
                {focusedRoute?.status === 'ok' && (
                  <>
                    <span>·</span>
                    <b>{minutesText(focusedRoute.durationMinutes)}</b>
                    {distanceText(focusedRoute.distanceMeters) && (
                      <span>({distanceText(focusedRoute.distanceMeters)})</span>
                    )}
                  </>
                )}
              </span>
              {focusedRoute?.status === 'ok' && focusedRoute.url && (
                <a
                  href={focusedRoute.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.focusRouteLink}
                >
                  <span>개인 경로</span>
                  <IconExternalLink size={11} />
                </a>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Destination Detail & Direct Map Launchers */}
      {destination ? (
        <section className={styles.detail} aria-labelledby="map-dest-title">
          <div className={styles.mapDestHead}>
            <span
              className={`${styles.mapDestEmblem} ${
                destinationKind === 'confirmed'
                  ? styles.mapDestEmblemConfirmed
                  : destinationKind === 'place'
                    ? styles.mapDestEmblemPlace
                    : styles.mapDestEmblemArea
              }`}
              aria-hidden="true"
            >
              <IconStarPin
                size={24}
                color="#fef08a"
                starColor={
                  destinationKind === 'confirmed'
                    ? '#047857'
                    : destinationKind === 'place'
                      ? '#be123c'
                      : '#1d4ed8'
                }
              />
            </span>
            <div className={styles.mapDestInfo}>
              {hasPlace && meeting.selectedPlace?.category && (
                <span className={styles.placeCategory}>
                  {categoryText(meeting.selectedPlace.category)}
                </span>
              )}
              <h2 id="map-dest-title" className={styles.mapDestName}>
                {destination.name}
              </h2>
              {when && (
                <p className={styles.placeMetaLine} style={{ marginTop: 2 }}>
                  <IconClock size={12} color="var(--primary)" />
                  <span>{when}</span>
                </p>
              )}
            </div>
          </div>

          <div className={styles.addressRow} style={{ marginTop: 12 }}>
            <p className={styles.placeMetaLine} style={{ flex: 1, minWidth: 0 }}>
              <IconPin size={13} color="var(--text-muted)" />
              <span>{destination.address}</span>
            </p>
            <button
              type="button"
              className={styles.copyAddrBtn}
              onClick={() => void copyAddress()}
              aria-label="주소 복사"
            >
              <IconCopy size={12} />
              <span>복사</span>
            </button>
          </div>

          {hasPlace && meeting.selectedPlace?.phone && (
            <p className={styles.placeMetaLine} style={{ marginTop: 6 }}>
              <IconPhone size={13} color="var(--text-muted)" />
              <a href={`tel:${meeting.selectedPlace.phone}`}>{meeting.selectedPlace.phone}</a>
            </p>
          )}

          {metrics && (
            <>
              <div className="hero-meta" style={{ marginTop: 14, marginBottom: 4 }}>
                <div className="meta-pill">
                  <span className="meta-score-label">최대 소요</span>
                  <b>{minutesText(metrics.maxMinutes)}</b>
                </div>
                <div className="meta-pill">
                  <span className="meta-score-label">시간 편차</span>
                  <b>{minutesText(metrics.gapMinutes)}</b>
                </div>
                <div className="meta-pill">
                  <span className="meta-score-label">균형도</span>
                  <b>{balanceScore(metrics)}</b>
                </div>
              </div>
              {insight && <p className={styles.insightLine}>{insight}</p>}
            </>
          )}

          <div className={styles.linkGrid}>
            <a
              className={flowStyles.secondary}
              href={kakaoMapLink(destination)}
              target="_blank"
              rel="noreferrer"
            >
              <IconMap size={15} color="var(--primary)" />
              <span>카카오맵</span>
            </a>
            <a
              className={flowStyles.secondary}
              href={kakaoRouteLink(destination)}
              target="_blank"
              rel="noreferrer"
            >
              <IconNavigation size={15} color="var(--primary)" />
              <span>길찾기</span>
            </a>
            <a
              className={flowStyles.secondary}
              href={naverMapLink(destination)}
              target="_blank"
              rel="noreferrer"
            >
              <IconPin size={15} color="var(--primary)" />
              <span>네이버지도</span>
            </a>
            <Link
              className={flowStyles.secondary}
              href={meetingPath(meeting.id, isConfirmed ? 'done' : resumeStep(meeting))}
            >
              <IconClock size={15} color="var(--primary)" />
              <span>상세 보기</span>
            </Link>
          </div>
        </section>
      ) : (
        <section className={styles.detail}>
          <h3>아직 약속장소가 정해지지 않았어요</h3>
          <p className={styles.balanceHint}>
            참가자를 입력하고 추천을 받으면 지도에서 약속장소를 바로 확인할 수 있어요.
          </p>
        </section>
      )}

      {destination && routes && (
        <DepartureTimeline
          people={meeting.participants}
          routes={routes}
          scheduledAt={meeting.scheduledAt}
          destinationName={destination.name}
          focusedPersonId={focusedPersonId}
          onSelectPerson={(pid) => setFocusedPersonId((prev) => (prev === pid ? null : pid))}
        />
      )}

      {toast && (
        <div className={styles.toast} role="status" aria-live="polite">
          <span>{toast}</span>
        </div>
      )}
    </FlowLayout>
  );
}
