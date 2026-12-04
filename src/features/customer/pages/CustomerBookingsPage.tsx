import { useState } from 'react';
import { ArrowRight, ClipboardList, History, MapPin, RefreshCw, Wrench } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { BOOKING_STATUS_META } from '@/types/booking';
import { cn } from '@/utils/cn';
import styles from './CustomerBookingsPage.module.css';

type BookingTab = 'active' | 'history';

export function CustomerBookingsPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<BookingTab>('active');
  const {
    data: activeBooking,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useActiveBooking();

  useActiveBookingSync(activeBooking?.id);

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
          onClick={() => setActiveTab('active')}
        >
          <span>Đang xử lý</span>
          {activeBooking && <span className={styles.tabCount}>1</span>}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={cn(styles.tab, activeTab === 'history' && styles.tabActive)}
          onClick={() => setActiveTab('history')}
        >
          <span>Lịch sử</span>
        </button>
      </div>

      <div className={styles.singleBookingArea}>
        {activeTab === 'history' ? (
          <div className={styles.historyNoticeCard} role="tabpanel" aria-label="Lịch sử đơn">
            <div className={styles.emptyIconBox} aria-hidden="true">
              <History size={34} />
            </div>
            <h3 className={styles.emptyTitle}>Lịch sử đơn cứu hộ</h3>
            <p className={styles.historyDesc}>
              Danh sách các đơn đã hoàn thành hoặc đã hủy sẽ được đồng bộ trực tiếp tại đây khi tính
              năng tra cứu lịch sử đơn được kết nối.
            </p>
          </div>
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
              {new Date(activeBooking.createdAt).toLocaleString('vi-VN')}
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
