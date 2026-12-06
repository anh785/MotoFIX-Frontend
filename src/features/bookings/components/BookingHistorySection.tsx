import { ArrowRight, CheckCircle2, Clock, History, MapPin, Star, Wrench } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { formatVnd } from '@/features/provider/utils/offerFormat';
import {
  BOOKING_STATUS_META,
  type ActiveBooking,
  type BookingHistoryFilter,
  type SpringPage,
} from '@/types/booking';
import { cn } from '@/utils/cn';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
  formatShortBookingCode,
  getReviewEligibility,
} from '../utils/phase08Utils';
import styles from './BookingHistorySection.module.css';

interface BookingHistorySectionProps {
  role: 'CUSTOMER' | 'PROVIDER';
  filter: BookingHistoryFilter;
  page: number;
  data?: SpringPage<ActiveBooking>;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onFilterChange: (next: BookingHistoryFilter) => void;
  onPageChange: (nextPage: number) => void;
}

const FILTERS: Array<{ value: BookingHistoryFilter; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

export function BookingHistorySection({
  role,
  filter,
  page,
  data,
  isLoading,
  isFetching,
  isError,
  error,
  onRetry,
  onFilterChange,
  onPageChange,
}: BookingHistorySectionProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const items = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const currentPage = data?.page ?? page;

  return (
    <div className={styles.historyWrap} role="tabpanel" aria-label="Lịch sử đơn">
      <div className={styles.filterRow}>
        <div className={styles.filterPills} role="group" aria-label="Lọc trạng thái lịch sử">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={cn(styles.filterBtn, filter === item.value && styles.filterActive)}
              aria-pressed={filter === item.value}
              onClick={() => onFilterChange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {data && (
          <span className={styles.summaryCount}>
            {totalElements} đơn{isFetching ? ' · Đang cập nhật...' : ''}
          </span>
        )}
      </div>

      {isLoading ? (
        <Card padding="lg">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton height={116} width="100%" />
            <Skeleton height={116} width="100%" />
          </div>
        </Card>
      ) : isError ? (
        <Card padding="lg">
          <ErrorState
            title="Không thể tải lịch sử đơn cứu hộ"
            description={normalizeApiError(error).message}
            onRetry={onRetry}
          />
        </Card>
      ) : items.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<History size={28} />}
            title="Chưa có lịch sử phù hợp"
            description={
              filter === 'COMPLETED'
                ? 'Chưa có đơn cứu hộ nào ở trạng thái đã hoàn thành.'
                : filter === 'CANCELLED'
                  ? 'Chưa có đơn cứu hộ nào ở trạng thái đã hủy.'
                  : role === 'CUSTOMER'
                    ? 'Những đơn đã hoàn thành hoặc đã hủy sẽ được lưu tại đây.'
                    : 'Công việc đã hoàn thành hoặc đã hủy sẽ xuất hiện tại đây.'
            }
          />
        </Card>
      ) : (
        <>
          <div className={styles.historyList}>
            {items.map((booking) => {
              const vehicleTitle =
                [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
                'Xe máy cứu hộ';
              const statusMeta = BOOKING_STATUS_META[booking.status] ?? {
                label: booking.status,
                tone: 'neutral' as const,
              };
              const detailPath =
                role === 'CUSTOMER'
                  ? `/customer/bookings/${booking.id}`
                  : `/provider/bookings/${booking.id}`;
              const reviewEligibility = role === 'CUSTOMER' ? getReviewEligibility(booking) : null;

              return (
                <article key={booking.id} className={styles.bookingCard}>
                  <div className={styles.cardHeader}>
                    <div>
                      <span className={styles.cardCodeDate}>
                        {formatShortBookingCode(booking.id)} · Tạo lúc{' '}
                        {formatBackendDateTime(booking.createdAt)}
                      </span>
                      <h3 className={styles.cardTitle}>{vehicleTitle}</h3>
                    </div>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  </div>

                  <div className={styles.infoGrid}>
                    <div className={styles.infoCell}>
                      <MapPin size={15} className={styles.infoIcon} aria-hidden="true" />
                      <span className={styles.truncate}>
                        {booking.address || 'Theo tọa độ GPS'}
                      </span>
                    </div>
                    <div className={styles.infoCell}>
                      <Wrench size={15} className={styles.infoIcon} aria-hidden="true" />
                      <span className={styles.truncate}>{booking.problemDescription}</span>
                    </div>
                  </div>

                  {booking.status === 'COMPLETED' && (
                    <div className={styles.metaRow}>
                      <span>
                        Hoàn tất: {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}{' '}
                        · {formatPaymentMethodLabel(booking.paymentMethod)}
                      </span>
                      <span className={styles.amountText}>
                        {booking.totalAmount != null ? formatVnd(booking.totalAmount) : '—'}
                      </span>
                    </div>
                  )}

                  {role === 'CUSTOMER' &&
                    booking.status === 'COMPLETED' &&
                    reviewEligibility &&
                    reviewEligibility.state !== 'NOT_APPLICABLE' && (
                      <div
                        className={cn(
                          styles.reviewStatusLine,
                          reviewEligibility.state === 'REVIEWED' && styles.reviewStatusDone,
                          reviewEligibility.state === 'EXPIRED' && styles.reviewStatusExpired,
                        )}
                      >
                        {reviewEligibility.state === 'REVIEWED' ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : reviewEligibility.state === 'EXPIRED' ? (
                          <Clock size={14} aria-hidden="true" />
                        ) : (
                          <Star size={14} aria-hidden="true" />
                        )}
                        <span>{reviewEligibility.remainingText}</span>
                      </div>
                    )}

                  <div className={styles.cardFooter}>
                    <span className={styles.plateLabel}>
                      {booking.vehicleLicensePlate || 'Chưa có biển số'}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      rightIcon={<ArrowRight size={14} />}
                      onClick={() =>
                        navigate(detailPath, {
                          state: {
                            returnTo: `${location.pathname}${location.search}`,
                            returnLabel: 'Về Lịch sử đơn',
                            scrollY: window.scrollY,
                          },
                        })
                      }
                    >
                      Xem chi tiết
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className={styles.paginationBar} aria-label="Phân trang lịch sử">
              <span className={styles.pageInfo}>
                Trang {currentPage + 1} / {totalPages} ({totalElements} đơn)
              </span>
              <div className={styles.pageButtons}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={currentPage <= 0 || isFetching}
                  onClick={() => onPageChange(Math.max(0, currentPage - 1))}
                >
                  Trang trước
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={currentPage + 1 >= totalPages || isFetching}
                  onClick={() => onPageChange(currentPage + 1)}
                >
                  Trang sau
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
