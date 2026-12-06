import { ArrowRight, ClipboardList, MapPin, RefreshCw, Wrench } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { BookingHistorySection } from '@/features/bookings/components/BookingHistorySection';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import {
  useCustomerBookingHistory,
  usePhase08TabSync,
} from '@/features/bookings/hooks/useBookingFlow';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import { BOOKING_STATUS_META, type BookingHistoryFilter } from '@/types/booking';
import { cn } from '@/utils/cn';
import styles from './CustomerBookingsPage.module.css';

type BookingTab = 'active' | 'history';

function parseHistoryFilter(raw: string | null): BookingHistoryFilter {
  if (raw === 'COMPLETED' || raw === 'CANCELLED') return raw;
  return 'ALL';
}

function parsePageParam(raw: string | null): number {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function CustomerBookingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  usePhase08TabSync();

  const activeTab: BookingTab = searchParams.get('tab') === 'history' ? 'history' : 'active';
  const historyFilter = parseHistoryFilter(searchParams.get('status'));
  const historyPage = parsePageParam(searchParams.get('page'));

  const updateQueryState = (next: {
    tab?: BookingTab;
    status?: BookingHistoryFilter;
    page?: number;
  }) => {
    const tab = next.tab ?? activeTab;
    const status = next.status ?? historyFilter;
    const page = next.page ?? historyPage;
    const params: Record<string, string> = {};
    if (tab === 'history') {
      params.tab = 'history';
      if (status !== 'ALL') params.status = status;
      if (page > 0) params.page = String(page);
    }
    setSearchParams(params, { replace: true });
  };

  const {
    data: activeBooking,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useActiveBooking();

  useActiveBookingSync(activeBooking?.id);

  const historyTotalQuery = useCustomerBookingHistory('ALL', 0, 10);
  const historyQuery = useCustomerBookingHistory(
    activeTab === 'history' ? historyFilter : 'ALL',
    activeTab === 'history' ? historyPage : 0,
    10,
    activeTab === 'history',
  );

  const vehicleHeading = activeBooking
    ? [
        [activeBooking.vehicleBrand, activeBooking.vehicleModel].filter(Boolean).join(' ').trim() ||
          'Yêu cầu cứu hộ xe máy',
        activeBooking.vehicleLicensePlate ? `(${activeBooking.vehicleLicensePlate})` : null,
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  return (
    <div className={styles.container}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Đơn của tôi</h2>
        <p className={styles.pageSubtitle}>
          Theo dõi đơn đang diễn ra và xem lại những lần sửa xe.
        </p>
      </div>

      <div className={styles.compactTabs} role="tablist" aria-label="Phân loại đơn cứu hộ">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'active'}
          className={cn(styles.tab, activeTab === 'active' && styles.tabActive)}
          onClick={() => updateQueryState({ tab: 'active' })}
        >
          <span>Đang xử lý</span>
          {activeBooking && <span className={styles.tabCount}>1</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={cn(styles.tab, activeTab === 'history' && styles.tabActive)}
          onClick={() => updateQueryState({ tab: 'history' })}
        >
          <span>Lịch sử</span>
          {historyTotalQuery.data && (
            <span className={styles.tabCount}>{historyTotalQuery.data.totalElements}</span>
          )}
        </button>
      </div>

      <div className={styles.singleBookingArea}>
        {activeTab === 'history' ? (
          <BookingHistorySection
            role="CUSTOMER"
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
        ) : isLoading ? (
          <Card padding="lg">
            <Skeleton height={16} width="32%" />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={24} width="55%" />
              <Skeleton height={16} width="75%" />
              <Skeleton height={16} width="65%" />
              <Skeleton height={44} width="100%" />
            </div>
          </Card>
        ) : isError ? (
          <Card padding="lg">
            <ErrorState
              title="Không thể tải thông tin đơn cứu hộ"
              description={normalizeApiError(error).message}
              onRetry={() => void refetch()}
            />
          </Card>
        ) : !activeBooking ? (
          <div className={styles.emptyStateCard} role="tabpanel" aria-label="Đơn đang xử lý">
            <div className={styles.emptyIconBox} aria-hidden="true">
              <ClipboardList size={36} />
            </div>
            <h3 className={styles.emptyTitle}>Bạn chưa có đơn đang xử lý</h3>
            <p className={styles.emptyDesc}>
              Khi có đơn cứu hộ đang hoạt động, trạng thái và thông tin chi tiết sẽ hiển thị tại đây
              để bạn theo dõi kịp thời.
            </p>
            <Button
              className={styles.emptyBtn}
              rightIcon={<ArrowRight size={16} />}
              onClick={() => navigate('/customer/rescue')}
            >
              Yêu cầu cứu hộ
            </Button>
          </div>
        ) : (
          <article
            className={styles.currentBookingCard}
            role="tabpanel"
            aria-label="Đơn cứu hộ đang diễn ra"
          >
            <div className={styles.overline}>
              <span className={styles.liveIndicator} aria-hidden="true" />
              <span>ĐƠN ĐANG DIỄN RA</span>
            </div>

            <div className={styles.currentTitleRow}>
              <h3 className={styles.currentTitle}>{vehicleHeading}</h3>
              <Badge tone={BOOKING_STATUS_META[activeBooking.status].tone} dot>
                {BOOKING_STATUS_META[activeBooking.status].label}
              </Badge>
            </div>

            <p className={styles.currentCode}>
              Mã đơn: {activeBooking.id} ·{' '}
              {formatBackendDateTime(activeBooking.createdAt)}
            </p>

            <div className={styles.currentDetails}>
              <div className={styles.currentDetail}>
                <Wrench size={17} className={styles.detailIcon} aria-hidden="true" />
                <span>{activeBooking.problemDescription}</span>
              </div>
              <div className={styles.currentDetail}>
                <MapPin size={17} className={styles.detailIcon} aria-hidden="true" />
                <span>{activeBooking.address || 'Theo tọa độ GPS'}</span>
              </div>
            </div>

            {activeBooking.status === 'SEARCHING' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Button
                  fullWidth
                  rightIcon={<ArrowRight size={16} />}
                  onClick={() => navigate(`/customer/bookings/${activeBooking.id}`)}
                >
                  Xem màn hình tìm thợ
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  leftIcon={<RefreshCw size={16} />}
                  loading={isFetching}
                  onClick={() => void refetch()}
                >
                  Cập nhật trạng thái
                </Button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Button
                  fullWidth
                  rightIcon={<ArrowRight size={16} />}
                  onClick={() => navigate(`/customer/bookings/${activeBooking.id}`)}
                >
                  Tiếp tục theo dõi đơn
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  leftIcon={<RefreshCw size={16} />}
                  loading={isFetching}
                  onClick={() => void refetch()}
                >
                  Cập nhật trạng thái
                </Button>
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
