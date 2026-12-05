import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  MapPin,
  Wallet,
  Wrench,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { BookingHistorySection } from '@/features/bookings/components/BookingHistorySection';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { usePhase08TabSync } from '@/features/bookings/hooks/useBookingFlow';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { BOOKING_STATUS_META, type BookingHistoryFilter } from '@/types/booking';
import { cn } from '@/utils/cn';
import { useAcceptedOffers, useProviderBookingHistory } from '../hooks/useProviderData';
import { formatDistanceMeters, formatVnd } from '../utils/offerFormat';
import styles from './ProviderBookingsPage.module.css';

function parseHistoryFilter(raw: string | null): BookingHistoryFilter {
  if (raw === 'COMPLETED' || raw === 'CANCELLED') return raw;
  return 'ALL';
}

function parsePageParam(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function ProviderBookingsPage() {
  usePhase08TabSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: 'active' | 'history' = searchParams.get('tab') === 'history' ? 'history' : 'active';
  const historyFilter = parseHistoryFilter(searchParams.get('status'));
  const historyPage = parsePageParam(searchParams.get('page'));

  const updateQueryState = (next: {
    tab?: 'active' | 'history';
    status?: BookingHistoryFilter;
    page?: number;
  }) => {
    const nextTab = next.tab ?? tab;
    const status = next.status ?? historyFilter;
    const page = next.page ?? historyPage;
    const params: Record<string, string> = {};
    if (nextTab === 'history') {
      params.tab = 'history';
      if (status !== 'ALL') params.status = status;
      if (page > 0) params.page = String(page);
    }
    setSearchParams(params, { replace: true });
  };

  const wsStatus = useWebSocketStatus();
  const shouldPollFallback = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  const {
    data: activeBooking,
    isLoading: activeLoading,
    isError: activeError,
    error: activeErrObj,
    refetch: refetchActive,
  } = useActiveBooking();

  const {
    data: acceptedOffers = [],
    isLoading: acceptedLoading,
    isError: acceptedError,
    error: acceptedErrObj,
    refetch: refetchAccepted,
  } = useAcceptedOffers(true, shouldPollFallback);

  const historyTotalQuery = useProviderBookingHistory('ALL', 0, 10);
  const historyQuery = useProviderBookingHistory(
    tab === 'history' ? historyFilter : 'ALL',
    tab === 'history' ? historyPage : 0,
    10,
    tab === 'history',
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Đơn của tôi</h2>
        <p className={styles.pageSubtitle}>
          Theo dõi các yêu cầu đã đồng ý chờ khách chọn và công việc cứu hộ được phân công.
        </p>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Phân loại đơn của thợ">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          className={cn(styles.tabBtn, tab === 'active' && styles.tabActive)}
          onClick={() => updateQueryState({ tab: 'active' })}
        >
          Đang xử lý
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          className={cn(styles.tabBtn, tab === 'history' && styles.tabActive)}
          onClick={() => updateQueryState({ tab: 'history' })}
        >
          <span>Lịch sử</span>
          {historyTotalQuery.data && (
            <span style={{ marginLeft: 6, fontSize: 12 }}>
              ({historyTotalQuery.data.totalElements})
            </span>
          )}
        </button>
      </div>

      {tab === 'active' ? (
        activeLoading || acceptedLoading ? (
          <Card padding="lg">
            <Skeleton height={140} width="100%" />
          </Card>
        ) : activeError || acceptedError ? (
          <Card padding="lg">
            <ErrorState
              title="Không thể tải thông tin đơn của bạn"
              description={normalizeApiError(activeErrObj ?? acceptedErrObj).message}
              onRetry={() => {
                void refetchActive();
                void refetchAccepted();
              }}
            />
          </Card>
        ) : activeBooking ? (
          <Card padding="lg" className={styles.activeJobCard}>
            <div className={styles.overline}>
              <span className={styles.liveDot} aria-hidden="true" />
              <span>CÔNG VIỆC ĐANG ĐƯỢC PHÂN CÔNG</span>
            </div>

            <div className={styles.titleRow}>
              <h3 className={styles.jobTitle}>
                {[activeBooking.vehicleBrand, activeBooking.vehicleModel]
                  .filter(Boolean)
                  .join(' ') || 'Xe máy cứu hộ'}
              </h3>
              <Badge tone={BOOKING_STATUS_META[activeBooking.status]?.tone ?? 'info'}>
                {BOOKING_STATUS_META[activeBooking.status]?.label ?? activeBooking.status}
              </Badge>
            </div>

            <p className={styles.codeSub}>
              Mã đơn: {activeBooking.id}
              {activeBooking.vehicleLicensePlate
                ? ` · Biển số: ${activeBooking.vehicleLicensePlate}`
                : ''}
            </p>

            <div className={styles.detailLine}>
              <Wrench size={16} className={styles.detailIcon} aria-hidden="true" />
              <span>{activeBooking.problemDescription}</span>
            </div>

            {activeBooking.address && (
              <div className={styles.detailLine}>
                <MapPin size={16} className={styles.detailIcon} aria-hidden="true" />
                <span>{activeBooking.address}</span>
              </div>
            )}

            <Link
              to={`/provider/bookings/${activeBooking.id}`}
              style={{ marginTop: 6, display: 'block' }}
            >
              <Button fullWidth rightIcon={<ArrowRight size={16} />}>
                Vào công việc
              </Button>
            </Link>
          </Card>
        ) : acceptedOffers.length > 0 ? (
          <section className={styles.acceptedSection} aria-label="Offer đã đồng ý chờ khách chọn">
            <div className={styles.acceptedHead}>
              <h3>Đang chờ khách chọn thợ</h3>
              <Badge tone="warning">{acceptedOffers.length} yêu cầu</Badge>
            </div>
            <p className={styles.acceptedNote}>
              Bạn chưa có đơn đang làm. Khi khách hàng chọn bạn, công việc sẽ chuyển sang trạng thái
              đang xử lý tại đây.
            </p>

            {acceptedOffers.map((offer) => {
              const vehicle =
                [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                'Yêu cầu cứu hộ';
              const dist = formatDistanceMeters(offer.distanceM);

              return (
                <article key={offer.offerId} className={styles.acceptedCard}>
                  <span className={styles.acceptedIcon} aria-hidden="true">
                    <CheckCircle2 size={18} />
                  </span>

                  <div className={styles.acceptedBody}>
                    <div className={styles.titleRow}>
                      <strong>{vehicle}</strong>
                      <Badge tone="warning">Chờ khách chọn</Badge>
                    </div>
                    <p style={{ fontSize: 13.5, color: 'var(--text)' }}>
                      {offer.problemDescription || '—'}
                    </p>
                    <div className={styles.acceptedMeta}>
                      {dist && (
                        <span>
                          <MapPin size={12} style={{ display: 'inline', marginRight: 4 }} />
                          {dist}
                        </span>
                      )}
                      {offer.estimatedMin != null && offer.estimatedMax != null && (
                        <span>
                          <Wallet size={12} style={{ display: 'inline', marginRight: 4 }} />
                          {formatVnd(offer.estimatedMin)} – {formatVnd(offer.estimatedMax)}
                        </span>
                      )}
                      {offer.estimatedArrivalMinutes != null && (
                        <span>
                          <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                          Dự kiến {offer.estimatedArrivalMinutes} phút
                        </span>
                      )}
                    </div>
                  </div>

                  <Link to={`/provider/accepted-offers/${offer.offerId}`}>
                    <Button variant="secondary" size="sm" rightIcon={<ChevronRight size={15} />}>
                      Xem chi tiết
                    </Button>
                  </Link>
                </article>
              );
            })}
          </section>
        ) : (
          <Card padding="lg">
            <EmptyState
              icon={<ClipboardList size={28} />}
              title="Bạn chưa có đơn đang làm"
              description="Hãy quay lại Trang chủ để bật nhận đơn và phản hồi các yêu cầu cứu hộ mới."
              action={
                <Link to="/provider">
                  <Button rightIcon={<ArrowRight size={16} />}>Xem yêu cầu mới</Button>
                </Link>
              }
            />
          </Card>
        )
      ) : (
        <BookingHistorySection
          role="PROVIDER"
          filter={historyFilter}
          page={historyPage}
          data={historyQuery.data}
          isLoading={historyQuery.isLoading}
          isFetching={historyQuery.isFetching}
          isError={historyQuery.isError}
          error={historyQuery.error}
          onRetry={() => void historyQuery.refetch()}
          onFilterChange={(status) => updateQueryState({ tab: 'history', status, page: 0 })}
          onPageChange={(page) => updateQueryState({ tab: 'history', page })}
        />
      )}
    </div>
  );
}
