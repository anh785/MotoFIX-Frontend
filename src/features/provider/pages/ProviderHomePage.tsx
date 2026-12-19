import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Wallet,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';
import {
  useAcceptedOffers,
  useIncomingOffers,
  useProviderProfile,
  useToggleProviderActiveMutation,
} from '../hooks/useProviderData';
import {
  GPS_MAX_ACCURACY_M,
  GPS_MAX_AGE_MS,
  providerLocationService,
  useProviderGpsStore,
} from '../services/providerLocationService';
import {
  formatCountdownSeconds,
  formatDateTimeShort,
  formatDistanceMeters,
  formatRouteDuration,
  formatTimeClock,
  formatVnd,
  parseBackendDateTime,
} from '../utils/offerFormat';
import styles from './ProviderHomePage.module.css';

export function ProviderHomePage() {
  const userId = useAuthStore((state) => state.user?.id);
  const wsStatus = useWebSocketStatus();
  const shouldPollFallback = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  const {
    data: profile,
    isLoading: profileLoading,
    isError: profileError,
    error: profileErrObj,
    refetch: refetchProfile,
  } = useProviderProfile();

  const { data: activeBooking } = useActiveBooking();

  const {
    data: incomingOffers = [],
    isLoading: incomingLoading,
    isError: incomingError,
    error: incomingErrObj,
    refetch: refetchIncoming,
  } = useIncomingOffers(Boolean(profile), shouldPollFallback);

  const {
    data: acceptedOffers = [],
    isLoading: acceptedLoading,
    refetch: refetchAccepted,
  } = useAcceptedOffers(Boolean(profile), shouldPollFallback);

  const toggleActiveMutation = useToggleProviderActiveMutation();
  const gpsState = useProviderGpsStore();
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredSyncTriggeredRef = useRef<string>('');

  useEffect(() => {
    if (incomingOffers.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [incomingOffers.length]);

  const offerRemainingMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const offer of incomingOffers) {
      const expiresMs = parseBackendDateTime(offer.expiresAt);
      if (expiresMs != null) {
        map.set(offer.offerId, Math.max(0, Math.ceil((expiresMs - nowMs) / 1000)));
      }
    }
    return map;
  }, [incomingOffers, nowMs]);

  useEffect(() => {
    const expiredIds = incomingOffers
      .filter((o) => {
        const rem = offerRemainingMap.get(o.offerId);
        return rem != null && rem <= 0;
      })
      .map((o) => o.offerId)
      .sort()
      .join(',');

    if (expiredIds && expiredSyncTriggeredRef.current !== expiredIds) {
      expiredSyncTriggeredRef.current = expiredIds;
      void refetchIncoming();
      void refetchAccepted();
    }
  }, [incomingOffers, offerRemainingMap, refetchIncoming, refetchAccepted]);

  const isApproved = profile?.approvalStatus === 'APPROVED';
  const isOnline = Boolean(profile?.isActive);
  const gpsHasError = gpsState.health === 'error' || Boolean(gpsState.errorMessage);
  const gpsIsStaleOrMissing = isOnline && (gpsState.isStale || gpsState.lastSampleAtMs == null);

  const handleToggleOnline = async () => {
    if (!profile || toggleActiveMutation.isPending) return;
    setToggleError(null);

    if (!isOnline && !isApproved) {
      setToggleError(
        profile.approvalStatus === 'PENDING'
          ? 'Hồ sơ thợ đang chờ phê duyệt, chưa thể bật nhận đơn.'
          : 'Hồ sơ thợ chưa được phê duyệt. Vui lòng cập nhật hồ sơ để gửi duyệt lại.',
      );
      return;
    }

    try {
      const nextState = !isOnline;
      const updated = await toggleActiveMutation.mutateAsync(nextState);
      toast.success(updated.isActive ? 'Đã bật trạng thái nhận đơn' : 'Đã tắt trạng thái nhận đơn');
    } catch (err) {
      const msg = err instanceof Error ? err.message : normalizeApiError(err).message;
      setToggleError(msg);
    }
  };

  const handleManualGpsSync = async () => {
    setToggleError(null);
    try {
      await providerLocationService.syncNow({ forceFresh: true, userId });
      toast.success('Đã cập nhật vị trí GPS mới nhất');
    } catch {
      // Lỗi GPS đã được lưu vào gpsState.errorMessage để hiển thị một cảnh báo duy nhất
    }
  };

  if (profileLoading) {
    return (
      <div className={styles.wrap}>
        <Skeleton height={28} width="38%" />
        <Card padding="lg">
          <Skeleton height={86} width="100%" />
        </Card>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className={styles.wrap}>
        <Card padding="lg">
          <ErrorState
            title="Không thể tải trạng thái đối tác thợ"
            description={normalizeApiError(profileErrObj).message}
            onRetry={() => void refetchProfile()}
          />
        </Card>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className={styles.wrap}>
        <Card padding="lg">
          <EmptyState
            icon={<ShieldCheck size={28} />}
            title="Chưa có hồ sơ thợ sửa xe"
            description="Tài khoản chưa hoàn tất đăng ký hồ sơ đối tác thợ. Hãy gửi hồ sơ trong mục Tài khoản."
            action={
              <Link to="/provider/provider-profile">
                <Button>Tạo hồ sơ thợ</Button>
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const pendingValidOffers = incomingOffers.filter((offer) => {
    const rem = offerRemainingMap.get(offer.offerId);
    return rem == null || rem > 0;
  });

  return (
    <div className={styles.wrap}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Yêu cầu mới</h2>
        <p className={styles.pageSubtitle}>
          Bật trạng thái nhận đơn và duy trì GPS để tiếp nhận yêu cầu cứu hộ trong khu vực.
        </p>
      </div>

      <div className={styles.grid}>
        <div className={styles.mainCol}>
          <section
            className={cn(styles.availabilityCard, isOnline && styles.availabilityOnline)}
            aria-label="Trạng thái nhận đơn và GPS"
          >
            <div className={styles.availabilityTop}>
              <div className={styles.availabilityInfo}>
                <span
                  className={cn(styles.statusCircle, isOnline && styles.statusCircleOnline)}
                  aria-hidden="true"
                >
                  {isOnline ? <CheckCircle2 size={20} /> : <Clock size={20} />}
                </span>
                <div>
                  <strong className={styles.availabilityTitle}>
                    {isOnline ? 'Đang bật nhận đơn' : 'Đang tắt nhận đơn'}
                  </strong>
                  <p className={styles.availabilityDesc}>
                    {isOnline
                      ? 'Bạn đang trực tuyến và có thể nhận yêu cầu cứu hộ mới phù hợp bán kính.'
                      : isApproved
                        ? 'Bật công tắc bên cạnh để cập nhật GPS và bắt đầu nhận yêu cầu mới.'
                        : 'Chỉ hồ sơ Đã phê duyệt (APPROVED) mới được phép bật nhận đơn.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isOnline}
                aria-label="Bật tắt nhận đơn"
                disabled={toggleActiveMutation.isPending || (!isOnline && !isApproved)}
                onClick={() => void handleToggleOnline()}
                className={cn(
                  styles.toggleSwitch,
                  (isOnline || (toggleActiveMutation.isPending && toggleActiveMutation.variables === true)) &&
                  styles.toggleSwitchOn,
                )}
              />
            </div>

            <div className={styles.gpsBar}>
              <div className={styles.gpsMeta}>
                <LocateFixed size={15} aria-hidden="true" />
                {isOnline ? (
                  <span className={gpsIsStaleOrMissing ? styles.gpsWarnText : styles.gpsFreshDot}>
                    {gpsState.syncing
                      ? 'Đang lấy mẫu GPS...'
                      : gpsState.lastSampleAtMs
                        ? `GPS cập nhật lúc ${formatTimeClock(gpsState.lastSampleAtMs)}${gpsState.accuracyM != null
                          ? ` · Sai số ~${Math.round(gpsState.accuracyM)} m`
                          : ''
                        }`
                        : 'Đang chờ tọa độ GPS hợp lệ...'}
                  </span>
                ) : (
                  <span>
                    GPS chỉ cập nhật khi bạn bật nhận đơn (độ chính xác ≤ {GPS_MAX_ACCURACY_M} m).
                  </span>
                )}
              </div>

              {isOnline && (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<RefreshCw size={13} />}
                  loading={gpsState.syncing}
                  onClick={() => void handleManualGpsSync()}
                >
                  Cập nhật GPS ngay
                </Button>
              )}
            </div>

            {toggleError && (
              <div className={`${styles.alertBox} ${styles.alertError}`} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{toggleError}</span>
              </div>
            )}

            {isOnline &&
              (gpsIsStaleOrMissing || gpsHasError) &&
              gpsState.errorMessage &&
              gpsState.errorMessage !== toggleError && (
                <div className={`${styles.alertBox} ${styles.alertWarn}`} role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{gpsState.errorMessage}</span>
                </div>
              )}

            {isOnline && gpsState.isStale && !gpsState.errorMessage && (
              <div className={`${styles.alertBox} ${styles.alertWarn}`} role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>
                  GPS đã quá {GPS_MAX_AGE_MS / 1000} giây chưa có mẫu mới. Dù công tắc đang bật, hệ
                  thống sẽ tạm không gửi yêu cầu mới cho tới khi GPS được cập nhật lại.
                </span>
              </div>
            )}
          </section>

          {activeBooking && (
            <section className={styles.currentJob} aria-label="Công việc đang xử lý">
              <div className={styles.currentJobInfo}>
                <span className={styles.currentJobIcon}>
                  <Wrench size={20} aria-hidden="true" />
                </span>
                <div>
                  <h3>Công việc đang xử lý</h3>
                  {(activeBooking.vehicleBrand || activeBooking.vehicleModel) && (
                    <p>
                      {[activeBooking.vehicleBrand, activeBooking.vehicleModel]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                  )}
                </div>
              </div>
              <Link to={`/provider/bookings/${activeBooking.id}`} className={styles.currentJobLink}>
                Vào công việc <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
          )}

          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle}>Yêu cầu cứu hộ mới</h3>
            <Badge tone={pendingValidOffers.length > 0 ? 'info' : 'neutral'}>
              {pendingValidOffers.length} đang chờ
            </Badge>
          </div>

          {incomingLoading ? (
            <Card padding="md">
              <Skeleton height={92} width="100%" />
            </Card>
          ) : incomingError ? (
            <Card padding="md">
              <ErrorState
                title="Không thể tải yêu cầu cứu hộ mới"
                description={normalizeApiError(incomingErrObj).message}
                onRetry={() => void refetchIncoming()}
              />
            </Card>
          ) : pendingValidOffers.length === 0 ? (
            <Card padding="md">
              <EmptyState
                icon={<ClipboardList size={26} />}
                title="Chưa có yêu cầu cứu hộ mới"
                description={
                  isOnline
                    ? 'Những yêu cầu cứu hộ mới trong khu vực sẽ hiển thị ngay tại đây khi có khách tạo đơn.'
                    : 'Hãy bật trạng thái nhận đơn để hệ thống gửi các yêu cầu cứu hộ gần bạn.'
                }
              />
            </Card>
          ) : (
            <div className={styles.offerList}>
              {pendingValidOffers.map((offer) => {
                const vehicleLabel =
                  [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                  'Xe máy cần cứu hộ';
                const distanceText = formatDistanceMeters(offer.distanceM);
                const etaText = formatRouteDuration(offer.routeDurationSeconds);
                const remaining = offerRemainingMap.get(offer.offerId);

                return (
                  <article key={offer.offerId} className={styles.offerCard}>
                    <Avatar
                      name={offer.customerName || 'Khách hàng'}
                      src={offer.customerAvatarUrl}
                      size="md"
                    />

                    <div className={styles.offerMain}>
                      <div className={styles.offerTopRow}>
                        <strong className={styles.offerVehicle}>{vehicleLabel}</strong>
                        <Badge tone="warning">Chờ phản hồi</Badge>
                      </div>

                      <p className={styles.offerProblem}>
                        {offer.problemDescription || 'Sự cố xe cần hỗ trợ cứu hộ'}
                      </p>

                      {offer.address && <p className={styles.offerAddress}>{offer.address}</p>}

                      <div className={styles.offerMeta}>
                        {distanceText && (
                          <span className={styles.metaItem}>
                            <MapPin size={13} aria-hidden="true" />
                            <span>{distanceText}</span>
                          </span>
                        )}
                        {etaText && (
                          <span className={styles.metaItem}>
                            <Navigation size={13} aria-hidden="true" />
                            <span>{etaText}</span>
                          </span>
                        )}
                        {remaining != null && (
                          <span className={cn(styles.metaItem, styles.metaCountdown)}>
                            <Clock size={13} aria-hidden="true" />
                            <span>Còn {formatCountdownSeconds(remaining)}</span>
                          </span>
                        )}
                        {offer.sentAt && (
                          <span className={styles.metaItem}>
                            <span>Nhận lúc {formatDateTimeShort(offer.sentAt)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <Link to={`/provider/offers/${offer.offerId}`} className={styles.offerAction}>
                      <Button
                        variant="secondary"
                        size="sm"
                        fullWidth
                        rightIcon={<ChevronRight size={15} />}
                      >
                        Xem chi tiết
                      </Button>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}

          {!acceptedLoading && acceptedOffers.length > 0 && (
            <>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>Đang chờ khách lựa chọn</h3>
                <Badge tone="warning">{acceptedOffers.length} đã đồng ý</Badge>
              </div>

              <div className={styles.offerList}>
                {acceptedOffers.map((offer) => {
                  const vehicleLabel =
                    [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                    'Yêu cầu cứu hộ';

                  return (
                    <article
                      key={offer.offerId}
                      className={cn(styles.offerCard, styles.offerCardAccepted)}
                    >
                      <span
                        className={cn(styles.offerIconCircle, styles.offerIconGreen)}
                        aria-hidden="true"
                      >
                        <CheckCircle2 size={20} />
                      </span>

                      <div className={styles.offerMain}>
                        <div className={styles.offerTopRow}>
                          <strong className={styles.offerVehicle}>{vehicleLabel}</strong>
                          <Badge tone="warning">Chờ khách chọn</Badge>
                        </div>
                        <p className={styles.offerProblem}>
                          {offer.problemDescription ||
                            'Đã đồng ý nhận yêu cầu. Chờ khách xác nhận chọn thợ.'}
                        </p>
                        <div className={styles.offerMeta}>
                          {offer.estimatedMin != null && offer.estimatedMax != null && (
                            <span className={styles.metaItem}>
                              <Wallet size={13} aria-hidden="true" />
                              <span>
                                {formatVnd(offer.estimatedMin)} – {formatVnd(offer.estimatedMax)}
                              </span>
                            </span>
                          )}
                          {offer.estimatedArrivalMinutes != null && (
                            <span className={styles.metaItem}>
                              <Clock size={13} aria-hidden="true" />
                              <span>Dự kiến {offer.estimatedArrivalMinutes} phút</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <Link
                        to={`/provider/accepted-offers/${offer.offerId}`}
                        className={styles.offerAction}
                      >
                        <Button
                          variant="secondary"
                          size="sm"
                          fullWidth
                          rightIcon={<ChevronRight size={15} />}
                        >
                          Xem chi tiết
                        </Button>
                      </Link>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <aside className={styles.asideCol}>
          <Card padding="md" className={styles.overviewCard}>
            <div className={styles.asideHead}>
              <h3 className={styles.asideTitle}>Tổng quan công việc</h3>
              <ClipboardList size={18} className={styles.asideIcon} aria-hidden="true" />
            </div>

            <div className={styles.statGrid}>
              <div className={styles.statBubble}>
                <strong>{pendingValidOffers.length}</strong>
                <small>Yêu cầu mới</small>
              </div>
              <div className={styles.statBubble}>
                <strong>{acceptedOffers.length}</strong>
                <small>Đã đồng ý</small>
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <Link to="/provider/bookings">
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  rightIcon={<ArrowRight size={15} />}
                >
                  Xem đơn của tôi
                </Button>
              </Link>
            </div>
          </Card>

          <Card padding="md">
            <div className={styles.asideHead}>
              <h3 className={styles.asideTitle}>Điều kiện nhận đơn</h3>
              <ShieldCheck size={18} className={styles.asideIcon} aria-hidden="true" />
            </div>

            <div className={styles.conditionList}>
              <div className={styles.conditionRow}>
                <CheckCircle2 size={15} className={styles.asideIcon} aria-hidden="true" />
                <span>
                  Hồ sơ thợ ở trạng thái Đã phê duyệt ({profile.businessName || 'Đạt chuẩn'}).
                </span>
              </div>
              <div className={styles.conditionRow}>
                <CheckCircle2 size={15} className={styles.asideIcon} aria-hidden="true" />
                <span>Công tắc nhận đơn đang bật và không có công việc cứu hộ đang xử lý.</span>
              </div>
              <div className={styles.conditionRow}>
                <CheckCircle2 size={15} className={styles.asideIcon} aria-hidden="true" />
                <span>
                  Vị trí GPS hợp lệ trong {GPS_MAX_AGE_MS / 60_000} phút với sai số ≤ {GPS_MAX_ACCURACY_M} m.
                </span>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
