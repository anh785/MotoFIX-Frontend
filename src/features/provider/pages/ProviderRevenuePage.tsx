import { ArrowRight, Banknote, Calendar, CheckCircle2, Landmark, Wallet } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { usePhase08TabSync } from '@/features/bookings/hooks/useBookingFlow';
import {
  formatBackendDateTime,
  formatDisplayDate,
  formatLocalDateIso,
  formatPaymentMethodLabel,
  formatShortBookingCode,
} from '@/features/bookings/utils/phase08Utils';
import { useProviderRevenue } from '../hooks/useProviderData';
import { formatVnd } from '../utils/offerFormat';
import styles from './ProviderRevenuePage.module.css';

export function ProviderRevenuePage() {
  usePhase08TabSync();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayIso = formatLocalDateIso();
  const rawDate = searchParams.get('date');
  const selectedDate = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : todayIso;

  const { data: revenue, isLoading, isError, error, refetch } = useProviderRevenue(selectedDate);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) return;
    setSearchParams({ date: nextDate }, { replace: true });
  };

  const bookings = revenue?.bookings ?? [];
  const totalRevenue = revenue?.totalRevenue ?? 0;
  const totalBookings = revenue?.totalBookings ?? 0;

  return (
    <div className={styles.wrap}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Doanh thu</h2>
        <p className={styles.pageSubtitle}>
          Số tiền đã xác nhận nhận thanh toán từ các đơn cứu hộ hoàn thành.
        </p>
      </div>

      <div className={styles.datePickerRow}>
        <label htmlFor="provider-revenue-date" className={styles.dateLabel}>
          <Calendar size={17} aria-hidden="true" />
          <span>Ngày thống kê</span>
        </label>
        <input
          id="provider-revenue-date"
          type="date"
          className={styles.dateInput}
          max={todayIso}
          value={selectedDate}
          onChange={(e) => handleDateChange(e.target.value)}
          aria-label="Chọn ngày doanh thu"
        />
      </div>

      {isLoading ? (
        <Card padding="lg">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Skeleton height={132} width="100%" />
            <Skeleton height={68} width="100%" />
            <Skeleton height={68} width="100%" />
          </div>
        </Card>
      ) : isError ? (
        <Card padding="lg">
          <ErrorState
            title="Không thể tải dữ liệu doanh thu"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        </Card>
      ) : (
        <>
          <section className={styles.highlightCard} aria-label="Tổng doanh thu theo ngày">
            <span className={styles.highlightLabel}>
              TỔNG THU NGÀY {formatDisplayDate(revenue?.date ?? selectedDate)}
            </span>
            <strong className={styles.highlightAmount}>{formatVnd(totalRevenue)}</strong>
            <div className={styles.highlightFoot}>
              <span className={styles.highlightFootItem}>
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{totalBookings} đơn đã thanh toán</span>
              </span>
              <span className={styles.highlightFootItem}>
                <Wallet size={15} aria-hidden="true" />
                <span>Đã nhận tiền</span>
              </span>
            </div>
          </section>

          <div className={styles.listHeading}>
            <h3>Chi tiết thu nhập</h3>
            <span>{totalBookings} giao dịch</span>
          </div>

          {bookings.length === 0 ? (
            <Card padding="lg">
              <EmptyState
                icon={<Wallet size={28} />}
                title="Không có giao dịch"
                description={`Chưa có khoản thu nào được xác nhận trong ngày ${formatDisplayDate(selectedDate)}.`}
              />
            </Card>
          ) : (
            <div className={styles.revenueList}>
              {bookings.map((item) => {
                const vehicle =
                  [item.vehicleBrand, item.vehicleModel].filter(Boolean).join(' ').trim() ||
                  'Xe máy cứu hộ';
                const completedStamp = formatBackendDateTime(
                  item.completedAt ?? item.updatedAt ?? item.createdAt,
                );

                return (
                  <article key={item.id} className={styles.revenueRow}>
                    <div className={styles.rowLeft}>
                      <span className={styles.rowIcon} aria-hidden="true">
                        {item.paymentMethod === 'BANK_TRANSFER' ? (
                          <Landmark size={18} />
                        ) : (
                          <Banknote size={18} />
                        )}
                      </span>
                      <div className={styles.rowMain}>
                        <b>
                          {vehicle}
                          {item.vehicleLicensePlate ? ` (${item.vehicleLicensePlate})` : ''}
                        </b>
                        <small>
                          {completedStamp} · {formatPaymentMethodLabel(item.paymentMethod)} ·{' '}
                          {formatShortBookingCode(item.id)}
                        </small>
                      </div>
                    </div>

                    <div className={styles.rowRight}>
                      <strong className={styles.rowAmount}>+{formatVnd(item.totalAmount)}</strong>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        rightIcon={<ArrowRight size={14} />}
                        onClick={() =>
                          navigate(`/provider/bookings/${item.id}`, {
                            state: {
                              returnTo: `${location.pathname}${location.search}`,
                              returnLabel: 'Về Doanh thu',
                              scrollY: window.scrollY,
                            },
                          })
                        }
                      >
                        Chi tiết
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <p className={styles.captionNote}>
            Chỉ thống kê các đơn ở trạng thái đã hoàn thành (COMPLETED) theo thời điểm xác nhận nhận
            tiền và giá trị báo giá được chấp nhận cuối cùng.
          </p>
        </>
      )}
    </div>
  );
}
