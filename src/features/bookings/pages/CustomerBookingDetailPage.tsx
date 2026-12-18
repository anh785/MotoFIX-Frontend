import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, History, Info, Share2, XCircle } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { Button, ConfirmDialog, ErrorState, Modal, Skeleton } from '@/components/ui';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import { FlowChatWidget } from '@/features/chat/components/FlowChatWidget';
import { usePublicProviderProfile } from '@/features/provider/hooks/useProviderData';
import { formatVnd } from '@/features/provider/utils/offerFormat';
import { FlowLayout } from '@/layouts/FlowLayout';
import { analytics } from '@/services/analytics';
import { isProviderSelectedStatus, type ActiveBooking, type QuoteResponse } from '@/types/booking';
import { useRescueDraftStore } from '../stores/rescueDraftStore';
import { BookingFlowHeader } from '../components/BookingFlowHeader';
import { BookingTrackingPanel } from '../components/BookingTrackingPanel';
import { QuoteCard } from '../components/QuoteCard';
import { QuoteHistoryModal } from '../components/QuoteHistoryModal';
import { ReviewBlock } from '../components/ReviewBlock';
import {
  useAcceptQuoteMutation,
  useBookingQuotes,
  useCancelBookingMutation,
} from '../hooks/useBookingFlow';
import { useBookingProviderLocation, useBookingRoute } from '../hooks/useBookingTracking';
import {
  canCustomerCancelBooking,
  canTrackProviderLocation,
  canViewBookingRoute,
  findAcceptedQuote,
  findPendingQuote,
} from '../utils/bookingRules';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
  formatShortBookingCode,
} from '../utils/phase08Utils';
import styles from './BookingFlowDetail.module.css';

export interface CustomerBookingDetailPageProps {
  booking: ActiveBooking;
  shouldPollFallback: boolean;
  onRefetchBooking: () => void;
}

export function CustomerBookingDetailPage({
  booking,
  shouldPollFallback,
  onRefetchBooking,
}: CustomerBookingDetailPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const detailNavState = location.state as {
    returnTo?: string;
    returnLabel?: string;
    scrollY?: number;
  } | null;

  const isTerminal = booking.status === 'COMPLETED' || booking.status === 'CANCELLED';
  const trackingAllowed = canTrackProviderLocation(booking);
  const routeAllowed = canViewBookingRoute(booking, 'CUSTOMER');
  const quotesAllowed =
    booking.status === 'INSPECTING' ||
    booking.status === 'AWAITING_QUOTE_APPROVAL' ||
    booking.status === 'IN_PROGRESS' ||
    booking.status === 'WAITING_PAYMENT' ||
    booking.status === 'COMPLETED' ||
    booking.status === 'CANCELLED';

  const locationQuery = useBookingProviderLocation(booking.id, trackingAllowed);
  const routeQuery = useBookingRoute(booking.id, routeAllowed);
  const quotesQuery = useBookingQuotes(
    booking.id,
    quotesAllowed,
    shouldPollFallback && !isTerminal,
  );
  const publicProviderQuery = usePublicProviderProfile(
    booking.providerId,
    Boolean(booking.providerId),
  );

  const acceptQuoteMutation = useAcceptQuoteMutation(booking.id);
  const cancelMutation = useCancelBookingMutation(booking.id);

  const [quoteToAccept, setQuoteToAccept] = useState<QuoteResponse | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [quoteDetailsOpen, setQuoteDetailsOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const acceptLockRef = useRef(false);
  const cancelLockRef = useRef(false);

  const quotes = quotesQuery.data ?? [];
  const pendingQuote = findPendingQuote(quotes);
  const acceptedQuote = findAcceptedQuote(quotes);
  const canCancel = canCustomerCancelBooking(booking, quotes);

  const handleConfirmAcceptQuote = async () => {
    if (!quoteToAccept || acceptLockRef.current || acceptQuoteMutation.isPending) return;
    acceptLockRef.current = true;
    setActionError(null);
    try {
      const accepted = await acceptQuoteMutation.mutateAsync(quoteToAccept.id);
      analytics.trackQuoteAccepted(booking.id, accepted.id, {
        quoteVersion: accepted.version,
        itemCount: accepted.items?.length ?? 0,
        value: accepted.totalAmount,
      });
      setQuoteToAccept(null);
      toast.success(`Đã chấp nhận báo giá v${accepted.version}.`);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setQuoteToAccept(null);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `customer-accept-quote-err-${apiErr.status}` });
      if (
        apiErr.status === 400 ||
        apiErr.status === 409 ||
        apiErr.isTimeout ||
        apiErr.status === 0
      ) {
        onRefetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      acceptLockRef.current = false;
    }
  };

  const handleConfirmCancel = async () => {
    if (cancelLockRef.current || cancelMutation.isPending) return;
    cancelLockRef.current = true;
    setActionError(null);
    try {
      await cancelMutation.mutateAsync(cancelReason);
      setCancelOpen(false);
      setCancelReason('');
      toast.success('Đã hủy đơn cứu hộ');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `customer-cancel-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        onRefetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      cancelLockRef.current = false;
    }
  };

  const activeTotalAmount = booking.totalAmount ?? acceptedQuote?.totalAmount ?? null;

  return (
    <FlowLayout
      title="Chi tiết đơn cứu hộ"
      backTo={detailNavState?.returnTo || '/customer/bookings'}
      backLabel={detailNavState?.returnLabel || 'Về Đơn của tôi'}
      backState={
        typeof detailNavState?.scrollY === 'number'
          ? { restoreScrollY: detailNavState.scrollY }
          : undefined
      }
    >
      <div className={styles.pageWrap}>
        <BookingFlowHeader
          booking={booking}
          role="CUSTOMER"
          providerProfile={publicProviderQuery.data}
        />

        <section className={styles.flowPanel}>
          {actionError && (
            <div className={styles.errorBanner} role="alert">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {booking.status === 'CANCELLED' && (
            <>
              <div className={styles.quietBox}>
                <XCircle size={32} color="var(--danger)" aria-hidden="true" />
                <h3>Đơn cứu hộ này đã được hủy</h3>
                <p>Yêu cầu cứu hộ đã kết thúc và không thể thao tác tiếp.</p>
                <div className={styles.actionToolsRow} style={{ marginTop: 8 }}>
                  {quotes.length > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<History size={14} />}
                      onClick={() => setHistoryOpen(true)}
                    >
                      Xem lịch sử báo giá ({quotes.length})
                    </Button>
                  )}
                  <Button
                    onClick={() => {
                      useRescueDraftStore.getState().prefillFromCancelledBooking(booking);
                      const hasLocation = Boolean(
                        useRescueDraftStore.getState().confirmedLocation,
                      );
                      navigate(hasLocation ? '/customer/rescue/details' : '/customer/rescue');
                    }}
                  >
                    Đặt lại đơn
                  </Button>
                  <Button variant="secondary" onClick={() => navigate('/customer/bookings')}>
                    Về Đơn của tôi
                  </Button>
                </div>
              </div>
              {acceptedQuote && <QuoteCard quote={acceptedQuote} role="CUSTOMER" />}
            </>
          )}

          {booking.status === 'COMPLETED' && (
            <div className={styles.doneState}>
              <div className={styles.doneIconCircle} aria-hidden="true">
                <CheckCircle2 size={38} />
              </div>
              <h2>Đã hoàn thành sửa chữa</h2>
              <p className={styles.doneSub}>
                Đơn {formatShortBookingCode(booking.id)} đã hoàn tất thanh toán. Cảm ơn bạn đã sử
                dụng dịch vụ MotoFix.
              </p>

              <div className={styles.doneSummaryCard}>
                <div className={styles.doneTotalRow}>
                  <span>Tổng thanh toán</span>
                  <b>{activeTotalAmount != null ? formatVnd(activeTotalAmount) : '—'}</b>
                </div>
                <div className={styles.doneMetaRow}>
                  <span>Phương thức</span>
                  <strong>{formatPaymentMethodLabel(booking.paymentMethod)}</strong>
                </div>
                <div className={styles.doneMetaRow}>
                  <span>Thời điểm hoàn tất</span>
                  <strong>{formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}</strong>
                </div>
                {acceptedQuote && (
                  <Button
                    type="button"
                    variant="secondary"
                    className={styles.receiptDetails}
                    onClick={() => setQuoteDetailsOpen(true)}
                  >
                    Xem chi tiết
                  </Button>
                )}
              </div>

              <ReviewBlock booking={booking} onRefetchBooking={onRefetchBooking} />

              <div className={styles.actionToolsRow} style={{ width: '100%' }}>
                {quotes.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Xem lịch sử báo giá ({quotes.length})
                  </Button>
                )}
                <Button variant="secondary" onClick={() => navigate('/customer/bookings')}>
                  Về Đơn của tôi
                </Button>
                <Button onClick={() => navigate('/customer/rescue')}>Tạo yêu cầu mới</Button>
              </div>
            </div>
          )}

          {booking.status !== 'COMPLETED' && booking.status !== 'CANCELLED' && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Share2 size={14} />}
                onClick={async () => {
                  const res = await shareRescueLocation({
                    address: booking.address,
                    latitude: booking.latitude,
                    longitude: booking.longitude,
                  });
                  if (res === 'copied') toast.success('Đã sao chép vị trí cứu hộ.');
                  else if (res === 'error') toast.error('Không thể chia sẻ vị trí lúc này.');
                }}
              >
                Chia sẻ vị trí
              </Button>
            </div>
          )}

          {isProviderSelectedStatus(booking.status) && (
            <>
              <div className={styles.panelHeading}>
                <h2>Đang chờ thợ xuất phát</h2>
                <p>
                  Bạn đã chọn thợ thành công. Thợ đang chuẩn bị di chuyển tới điểm cứu hộ của bạn.
                </p>
              </div>

              <div className={styles.mapPreview}>
                <MotoFixMap marker={{ latitude: booking.latitude, longitude: booking.longitude }} />
              </div>

              <div className={styles.infoBanner} role="status">
                <Clock size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <span>
                  Vị trí thợ và tuyến đường trực tiếp sẽ tự động hiển thị ngay khi thợ xác nhận bắt
                  đầu di chuyển.
                </span>
              </div>
            </>
          )}

          {booking.status === 'PROVIDER_EN_ROUTE' && (
            <>
              <div className={styles.panelHeading}>
                <h2>Thợ đang trên đường đến</h2>
                <p>Theo dõi vị trí thực tế của thợ và lộ trình dự kiến đến điểm cứu hộ.</p>
              </div>

              <BookingTrackingPanel
                booking={booking}
                role="CUSTOMER"
                providerLocation={locationQuery.location}
                isLocationStale={locationQuery.isStale}
                locationLoading={locationQuery.isLoading}
                locationError={locationQuery.error}
                wsStatus={locationQuery.wsStatus}
                route={routeQuery.route}
                routeLoading={routeQuery.isLoading}
                routeFetching={routeQuery.isFetching}
                routeError={routeQuery.isError}
                routeErrorMessage={routeQuery.errorMessage}
                cooldownSecondsLeft={routeQuery.cooldownSecondsLeft}
                rateLimitNotice={routeQuery.rateLimitNotice}
                onRefreshRoute={() => void routeQuery.refreshRoute()}
                onRetryLocation={() => void locationQuery.refetch()}
              />
            </>
          )}

          {(booking.status === 'INSPECTING' || booking.status === 'AWAITING_QUOTE_APPROVAL') && (
            <>
              <div className={styles.panelHeading}>
                <h2>Thợ đang kiểm tra xe</h2>
                <p>Sau khi kiểm tra, thợ sẽ gửi chẩn đoán và báo giá chính thức để bạn duyệt.</p>
              </div>

              {quotesQuery.isLoading ? (
                <Skeleton height={180} width="100%" />
              ) : quotesQuery.isError ? (
                <ErrorState
                  title="Không thể tải báo giá"
                  description={normalizeApiError(quotesQuery.error).message}
                  onRetry={() => void quotesQuery.refetch()}
                />
              ) : pendingQuote ? (
                <QuoteCard
                  quote={pendingQuote}
                  role="CUSTOMER"
                  canAccept
                  acceptLoading={acceptQuoteMutation.isPending}
                  onAcceptClick={(q) => setQuoteToAccept(q)}
                />
              ) : (
                <div className={styles.quietBox}>
                  <Clock size={30} color="var(--primary)" aria-hidden="true" />
                  <h3>Đang đợi thợ khám xe</h3>
                  <p>
                    Báo giá chi tiết từng hạng mục sẽ tự động xuất hiện tại đây ngay khi thợ gửi.
                  </p>
                </div>
              )}

              {quotes.length > 0 && (
                <div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Xem lịch sử báo giá ({quotes.length})
                  </Button>
                </div>
              )}
            </>
          )}

          {booking.status === 'IN_PROGRESS' && (
            <>
              <div className={styles.panelHeading}>
                <h2>Đang tiến hành sửa chữa</h2>
                <p>Theo dõi báo giá đang áp dụng và các điều chỉnh phát sinh (nếu có).</p>
              </div>

              {quotesQuery.isLoading ? (
                <Skeleton height={180} width="100%" />
              ) : quotesQuery.isError ? (
                <ErrorState
                  title="Không thể tải thông tin báo giá"
                  description={normalizeApiError(quotesQuery.error).message}
                  onRetry={() => void quotesQuery.refetch()}
                />
              ) : (
                <>
                  {pendingQuote && (
                    <>
                      <div className={styles.attentionBanner} role="alert">
                        <Info
                          size={17}
                          style={{ flexShrink: 0, marginTop: 2 }}
                          aria-hidden="true"
                        />
                        <span>
                          Thợ vừa gửi báo giá điều chỉnh <strong>v{pendingQuote.version}</strong>.
                          Bản đã duyệt v{acceptedQuote?.version ?? 1} vẫn có hiệu lực cho đến khi
                          bạn chấp nhận bản mới (hoặc hủy đơn nếu không đồng ý phát sinh).
                        </span>
                      </div>

                      <QuoteCard
                        quote={pendingQuote}
                        role="CUSTOMER"
                        comparedAcceptedQuote={acceptedQuote}
                        canAccept
                        acceptLoading={acceptQuoteMutation.isPending}
                        onAcceptClick={(q) => setQuoteToAccept(q)}
                      />
                    </>
                  )}

                  {acceptedQuote && (
                    <>
                      {pendingQuote && (
                        <div className={styles.sectionDivider}>
                          <h3>Báo giá đang áp dụng hiện tại</h3>
                        </div>
                      )}
                      <QuoteCard quote={acceptedQuote} role="CUSTOMER" />
                    </>
                  )}

                  <div className={styles.actionToolsRow}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<History size={14} />}
                      onClick={() => setHistoryOpen(true)}
                    >
                      Xem lịch sử báo giá ({quotes.length})
                    </Button>
                  </div>
                </>
              )}
            </>
          )}

          {booking.status === 'WAITING_PAYMENT' && (
            <>
              <div className={styles.panelHeading}>
                <h2>Thợ đã sửa xong – Chờ thanh toán</h2>
                <p>Vui lòng kiểm tra xe và thanh toán trực tiếp cho thợ theo báo giá đã duyệt.</p>
              </div>

              {acceptedQuote && acceptedQuote.items.length > 0 && (
                <div className={styles.paidItems}>
                  {acceptedQuote.items.map((item) => (
                    <div key={item.id} className={styles.paidItem}>
                      <CheckCircle2 size={16} className={styles.paidItemIcon} aria-hidden="true" />
                      <span>
                        {item.name} (SL {item.quantity})
                      </span>
                      <span className={styles.paidItemAmount}>{formatVnd(item.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className={styles.paymentHighlight}>
                <span>Số tiền cần thanh toán</span>
                <strong>{activeTotalAmount != null ? formatVnd(activeTotalAmount) : '—'}</strong>
                <p>
                  Tiền mặt hoặc chuyển khoản trực tiếp cho thợ sửa xe. Đang chờ thợ xác nhận đã nhận
                  tiền để hoàn tất đơn.
                </p>
              </div>

              {quotesQuery.isLoading ? (
                <Skeleton height={160} width="100%" />
              ) : (
                <>
                  <div className={styles.actionToolsRow}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<History size={14} />}
                      onClick={() => setHistoryOpen(true)}
                    >
                      Xem lịch sử báo giá ({quotes.length})
                    </Button>
                  </div>
                </>
              )}
            </>
          )}

          {canCancel && (
            <div className={styles.cancelZone}>
              <span style={{ fontSize: 13, color: 'var(--subtext)' }}>
                {booking.status === 'IN_PROGRESS'
                  ? 'Bạn có quyền hủy đơn khi đang thương lượng báo giá phát sinh chờ duyệt.'
                  : 'Bạn có thể hủy yêu cầu nếu không còn nhu cầu cứu hộ.'}
              </span>
              <Button
                type="button"
                variant="danger"
                size="lg"
                className={styles.customerCancelButton}
                onClick={() => setCancelOpen(true)}
              >
                Hủy đơn cứu hộ
              </Button>
            </div>
          )}
        </section>
      </div>

      {booking.status === 'COMPLETED' && acceptedQuote && (
        <Modal
          open={quoteDetailsOpen}
          onClose={() => setQuoteDetailsOpen(false)}
          title="Chi tiết báo giá"
          wide
          footer={<Button onClick={() => setQuoteDetailsOpen(false)}>Đóng</Button>}
        >
          <QuoteCard quote={acceptedQuote} role="CUSTOMER" />
        </Modal>
      )}

      <QuoteHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} quotes={quotes} />

      <ConfirmDialog
        open={Boolean(quoteToAccept)}
        title={`Chấp nhận báo giá v${quoteToAccept?.version ?? ''}`}
        description={
          quoteToAccept
            ? `Xác nhận chấp nhận báo giá v${quoteToAccept.version} với tổng chi phí ${formatVnd(quoteToAccept.totalAmount)}?`
            : ''
        }
        confirmLabel="Xác nhận chấp nhận"
        cancelLabel="Xem lại"
        loading={acceptQuoteMutation.isPending}
        onConfirm={() => void handleConfirmAcceptQuote()}
        onCancel={() => setQuoteToAccept(null)}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Hủy đơn cứu hộ"
        description="Bạn có chắc chắn muốn hủy đơn cứu hộ này? Hành động này sẽ kết thúc đơn đang thực hiện."
        confirmLabel="Xác nhận hủy đơn"
        cancelLabel="Giữ lại đơn"
        variant="danger"
        loading={cancelMutation.isPending}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          setCancelOpen(false);
          setCancelReason('');
        }}
      >
        <div className={styles.cancelReasonWrap}>
          <label htmlFor="customer-detail-cancel-reason" className={styles.cancelReasonLabel}>
            Lý do hủy đơn (không bắt buộc)
          </label>
          <input
            id="customer-detail-cancel-reason"
            type="text"
            maxLength={300}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ví dụ: Không đồng ý chi phí phát sinh / đã xử lý xong"
            className={styles.cancelReasonInput}
          />
        </div>
      </ConfirmDialog>

      <FlowChatWidget booking={booking} role="CUSTOMER" />
    </FlowLayout>
  );
}
