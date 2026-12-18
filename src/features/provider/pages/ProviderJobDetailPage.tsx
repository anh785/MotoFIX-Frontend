import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  History,
  Info,
  MapPin,
  Navigation,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Button, Card, ConfirmDialog, ErrorState, Modal, Skeleton } from '@/components/ui';
import { FlowChatWidget } from '@/features/chat/components/FlowChatWidget';
import { BookingFlowHeader } from '@/features/bookings/components/BookingFlowHeader';
import { BookingTrackingPanel } from '@/features/bookings/components/BookingTrackingPanel';
import { QuoteCard } from '@/features/bookings/components/QuoteCard';
import { QuoteEditorForm } from '@/features/bookings/components/QuoteEditorForm';
import { QuoteHistoryModal } from '@/features/bookings/components/QuoteHistoryModal';
import {
  useBookingDetail,
  useBookingQuotes,
  useBookingRealtimeSync,
  useCancelBookingMutation,
  useCompleteBookingMutation,
  useConfirmArrivedMutation,
  useConfirmEnRouteMutation,
  useConfirmPaymentMutation,
  useCreateInitialQuoteMutation,
  useReviseQuoteMutation,
  useRollbackQuoteMutation,
} from '@/features/bookings/hooks/useBookingFlow';
import {
  useBookingProviderLocation,
  useBookingRoute,
} from '@/features/bookings/hooks/useBookingTracking';
import {
  buildGoogleMapsDirectionsUrl,
  canShowProviderDirections,
} from '@/features/bookings/utils/navigationLinks';
import {
  canProviderCancelBooking,
  canProviderCompleteBooking,
  canProviderRollbackQuote,
  canTrackProviderLocation,
  canViewBookingRoute,
  findAcceptedQuote,
  findPendingQuote,
} from '@/features/bookings/utils/bookingRules';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
  formatShortBookingCode,
} from '@/features/bookings/utils/phase08Utils';
import { formatVnd } from '@/features/provider/utils/offerFormat';
import { analytics } from '@/services/analytics';
import {
  isProviderSelectedStatus,
  type CreateQuotePayload,
  type PaymentMethod,
} from '@/types/booking';
import styles from '@/features/bookings/pages/BookingFlowDetail.module.css';

export function ProviderJobDetailPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const navigate = useNavigate();

  const { shouldPollFallback } = useBookingRealtimeSync(bookingId);
  const {
    data: booking,
    isLoading: bookingLoading,
    isError: bookingError,
    error: bookingErrObj,
    refetch: refetchBooking,
  } = useBookingDetail(bookingId, shouldPollFallback);

  const isTerminal = booking?.status === 'COMPLETED' || booking?.status === 'CANCELLED';
  const trackingAllowed = canTrackProviderLocation(booking);
  const routeAllowed = canViewBookingRoute(booking, 'PROVIDER');
  const quotesAllowed =
    booking?.status === 'INSPECTING' ||
    booking?.status === 'AWAITING_QUOTE_APPROVAL' ||
    booking?.status === 'IN_PROGRESS' ||
    booking?.status === 'WAITING_PAYMENT' ||
    booking?.status === 'COMPLETED' ||
    booking?.status === 'CANCELLED';

  const locationQuery = useBookingProviderLocation(bookingId, trackingAllowed);
  const routeQuery = useBookingRoute(bookingId, routeAllowed);
  const quotesQuery = useBookingQuotes(bookingId, quotesAllowed, shouldPollFallback && !isTerminal);

  const enRouteMutation = useConfirmEnRouteMutation(bookingId ?? '');
  const arrivedMutation = useConfirmArrivedMutation(bookingId ?? '');
  const completeMutation = useCompleteBookingMutation(bookingId ?? '');
  const confirmPaymentMutation = useConfirmPaymentMutation(bookingId ?? '');
  const createQuoteMutation = useCreateInitialQuoteMutation(bookingId ?? '');
  const reviseQuoteMutation = useReviseQuoteMutation(bookingId ?? '');
  const rollbackMutation = useRollbackQuoteMutation(bookingId ?? '');
  const cancelMutation = useCancelBookingMutation(bookingId ?? '');

  const [showReviseEditor, setShowReviseEditor] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [completionOpen, setCompletionOpen] = useState(false);
  const [checkedItemIds, setCheckedItemIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [confirmPaymentOpen, setConfirmPaymentOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const transitionLockRef = useRef(false);
  const quoteLockRef = useRef(false);
  const paymentLockRef = useRef(false);
  const cancelLockRef = useRef(false);
  const reviseEditorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showReviseEditor) return;
    const raf = window.requestAnimationFrame(() => {
      reviseEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [showReviseEditor]);

  if (bookingLoading) {
    return (
      <div className={styles.pageWrap}>
        <Card padding="lg">
          <Skeleton height={24} width="45%" />
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton height={260} width="100%" />
            <Skeleton height={44} width="100%" />
          </div>
        </Card>
      </div>
    );
  }

  if (bookingError || !booking) {
    return (
      <div className={styles.pageWrap}>
        <Card padding="lg">
          <ErrorState
            title="Không thể tải chi tiết công việc"
            description={
              bookingErrObj
                ? normalizeApiError(bookingErrObj).message
                : 'Không tìm thấy đơn cứu hộ.'
            }
            onRetry={() => void refetchBooking()}
          />
        </Card>
      </div>
    );
  }

  const quotes = quotesQuery.data ?? [];
  const pendingQuote = findPendingQuote(quotes);
  const acceptedQuote = findAcceptedQuote(quotes);
  const canRollback = canProviderRollbackQuote(booking, quotes);
  const canComplete = canProviderCompleteBooking(booking, quotes);
  const canCancel = canProviderCancelBooking(booking);

  const handleEnRoute = async () => {
    if (transitionLockRef.current || enRouteMutation.isPending) return;
    transitionLockRef.current = true;
    setActionError(null);
    try {
      await enRouteMutation.mutateAsync();
      toast.success('Đã xác nhận bắt đầu di chuyển tới vị trí khách hàng.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-enroute-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
      }
    } finally {
      transitionLockRef.current = false;
    }
  };

  const handleArrived = async () => {
    if (transitionLockRef.current || arrivedMutation.isPending) return;
    transitionLockRef.current = true;
    setActionError(null);
    try {
      await arrivedMutation.mutateAsync();
      toast.success('Đã xác nhận đến nơi. Bạn có thể bắt đầu khám xe và lập báo giá.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-arrived-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
      }
    } finally {
      transitionLockRef.current = false;
    }
  };

  const handleCreateOrReviseQuote = async (
    mode: 'initial' | 'revise',
    payload: CreateQuotePayload,
  ) => {
    if (quoteLockRef.current) return;
    quoteLockRef.current = true;
    setActionError(null);
    try {
      if (mode === 'initial') {
        const res = await createQuoteMutation.mutateAsync(payload);
        toast.success(`Đã gửi báo giá chính thức v${res.version} cho khách hàng.`);
      } else {
        const res = await reviseQuoteMutation.mutateAsync(payload);
        setShowReviseEditor(false);
        toast.success(`Đã gửi báo giá điều chỉnh v${res.version} cho khách hàng.`);
      }
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-quote-err-${apiErr.status}` });
      if (
        apiErr.status === 400 ||
        apiErr.status === 409 ||
        apiErr.isTimeout ||
        apiErr.status === 0
      ) {
        void refetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      quoteLockRef.current = false;
    }
  };

  const handleConfirmRollback = async () => {
    if (quoteLockRef.current || rollbackMutation.isPending) return;
    quoteLockRef.current = true;
    setActionError(null);
    try {
      const reverted = await rollbackMutation.mutateAsync();
      setRollbackOpen(false);
      setShowReviseEditor(false);
      toast.success(`Đã hủy báo giá chờ và quay về bản v${reverted.version}.`);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setRollbackOpen(false);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-rollback-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      quoteLockRef.current = false;
    }
  };

  const handleConfirmComplete = async () => {
    if (transitionLockRef.current || completeMutation.isPending) return;
    transitionLockRef.current = true;
    setActionError(null);
    try {
      await completeMutation.mutateAsync();
      analytics.trackBookingCompleted(booking.id, {
        itemCount: acceptedItems.length,
        value: activeTotalAmount ?? undefined,
      });
      setCompletionOpen(false);
      setCheckedItemIds([]);
      toast.success('Đã xác nhận hoàn thành sửa chữa. Đơn chuyển sang chờ thanh toán.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCompletionOpen(false);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-complete-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      transitionLockRef.current = false;
    }
  };

  const handleConfirmPayment = async () => {
    if (paymentLockRef.current || confirmPaymentMutation.isPending) return;
    paymentLockRef.current = true;
    setActionError(null);
    try {
      await confirmPaymentMutation.mutateAsync(paymentMethod);
      analytics.trackPaymentCompleted(booking.id, {
        paymentMethod,
        value: activeTotalAmount ?? undefined,
      });
      setConfirmPaymentOpen(false);
      toast.success('Đã xác nhận nhận tiền. Đơn cứu hộ đã hoàn tất!');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setConfirmPaymentOpen(false);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-payment-err-${apiErr.status}` });
      if (
        apiErr.status === 400 ||
        apiErr.status === 403 ||
        apiErr.status === 409 ||
        apiErr.isTimeout ||
        apiErr.status === 0
      ) {
        void refetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      paymentLockRef.current = false;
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
      toast.success('Đã hủy công việc cứu hộ.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `provider-cancel-err-${apiErr.status}` });
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
        void quotesQuery.refetch();
      }
    } finally {
      cancelLockRef.current = false;
    }
  };

  const activeTotalAmount = booking.totalAmount ?? acceptedQuote?.totalAmount ?? null;
  const acceptedItems = acceptedQuote?.items ?? [];
  const allChecklistChecked =
    acceptedItems.length > 0 && checkedItemIds.length === acceptedItems.length;

  const handleOpenDirections = () => {
    const url = buildGoogleMapsDirectionsUrl(booking.latitude, booking.longitude);
    if (!url) {
      toast.error('Chưa có tọa độ hợp lệ để chỉ đường.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className={styles.pageWrap}>
      <BookingFlowHeader booking={booking} role="PROVIDER" />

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
              <h3>Công việc đã hủy</h3>
              <p>Đơn cứu hộ này đã được hủy và kết thúc.</p>
              <div className={styles.actionToolsRow} style={{ marginTop: 8 }}>
                {quotes.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Lịch sử báo giá ({quotes.length})
                  </Button>
                )}
                <Button variant="secondary" onClick={() => navigate('/provider/bookings')}>
                  Về Đơn của tôi
                </Button>
              </div>
            </div>
            {acceptedQuote && <QuoteCard quote={acceptedQuote} role="PROVIDER" />}
          </>
        )}

        {booking.status === 'COMPLETED' && (
          <div className={styles.doneState}>
            <div className={styles.doneIconCircle} aria-hidden="true">
              <CheckCircle2 size={38} />
            </div>
            <h2>Đã hoàn thành sửa chữa</h2>
            <p className={styles.doneSub}>
              Đơn {formatShortBookingCode(booking.id)} đã xác nhận thanh toán và hoàn tất.
            </p>

            <div className={styles.doneSummaryCard}>
              <div className={styles.doneTotalRow}>
                <span>Tổng tiền đã nhận</span>
                <b>{activeTotalAmount != null ? formatVnd(activeTotalAmount) : '—'}</b>
              </div>
              <div className={styles.doneMetaRow}>
                <span>Phương thức nhận tiền</span>
                <strong>{formatPaymentMethodLabel(booking.paymentMethod)}</strong>
              </div>
              <div className={styles.doneMetaRow}>
                <span>Thời điểm xác nhận</span>
                <strong>{formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}</strong>
              </div>
            </div>

            <div className={styles.actionToolsRow} style={{ width: '100%' }}>
              {quotes.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<History size={14} />}
                  onClick={() => setHistoryOpen(true)}
                >
                  Lịch sử báo giá ({quotes.length})
                </Button>
              )}
              <Button variant="secondary" onClick={() => navigate('/provider/bookings')}>
                Về Đơn của tôi
              </Button>
              <Button onClick={() => navigate('/provider/revenue')}>Xem doanh thu</Button>
            </div>
          </div>
        )}

        {isProviderSelectedStatus(booking.status) && (
          <>
            <div className={styles.panelHeading}>
              <h2>Nhận đơn thành công – Chuẩn bị xuất phát</h2>
              <p>Kiểm tra vị trí điểm cứu hộ và tuyến đường trước khi bắt đầu di chuyển.</p>
            </div>

            <BookingTrackingPanel
              booking={booking}
              role="PROVIDER"
              providerLocation={null}
              isLocationStale={false}
              route={routeQuery.route}
              routeLoading={routeQuery.isLoading}
              routeFetching={routeQuery.isFetching}
              routeError={routeQuery.isError}
              routeErrorMessage={routeQuery.errorMessage}
              cooldownSecondsLeft={routeQuery.cooldownSecondsLeft}
              rateLimitNotice={routeQuery.rateLimitNotice}
              onRefreshRoute={() => void routeQuery.refreshRoute()}
            />

            <div className={styles.actionToolsRow} style={{ width: '100%' }}>
              {canShowProviderDirections(booking.status) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  leftIcon={<Navigation size={16} />}
                  onClick={handleOpenDirections}
                >
                  Chỉ đường
                </Button>
              )}
              <Button
                type="button"
                size="lg"
                fullWidth
                loading={enRouteMutation.isPending}
                leftIcon={<Navigation size={16} />}
                onClick={() => void handleEnRoute()}
              >
                Tôi đang đến
              </Button>
            </div>
          </>
        )}

        {booking.status === 'PROVIDER_EN_ROUTE' && (
          <>
            <div className={styles.panelHeading}>
              <h2>Đang trên đường đến khách</h2>
              <p>Vị trí GPS của bạn tiếp tục đồng bộ định kỳ 30 giây cho khách hàng theo dõi.</p>
            </div>

            <BookingTrackingPanel
              booking={booking}
              role="PROVIDER"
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

            <div className={styles.actionToolsRow} style={{ width: '100%' }}>
              {canShowProviderDirections(booking.status) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  leftIcon={<Navigation size={16} />}
                  onClick={handleOpenDirections}
                >
                  Chỉ đường
                </Button>
              )}
              <Button
                type="button"
                size="lg"
                fullWidth
                loading={arrivedMutation.isPending}
                leftIcon={<MapPin size={16} />}
                onClick={() => void handleArrived()}
              >
                Đã đến nơi
              </Button>
            </div>
          </>
        )}

        {(booking.status === 'INSPECTING' || booking.status === 'AWAITING_QUOTE_APPROVAL') && (
          <>
            <div className={styles.panelHeading}>
              <h2>Kiểm tra xe và gửi báo giá</h2>
              <p>Chẩn đoán thực tế tình trạng xe và lập báo giá chính thức gửi khách hàng duyệt.</p>
            </div>

            {quotesQuery.isLoading ? (
              <Skeleton height={220} width="100%" />
            ) : quotesQuery.isError && quotes.length === 0 && !pendingQuote ? (
              <ErrorState
                title="Không thể tải thông tin báo giá"
                description={normalizeApiError(quotesQuery.error).message}
                onRetry={() => void quotesQuery.refetch()}
              />
            ) : pendingQuote ? (
              <>
                <div className={styles.infoBanner} role="status">
                  <Info size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                  <span>
                    Báo giá <strong>v{pendingQuote.version}</strong> đang chờ khách hàng duyệt. Bạn
                    có thể điều chỉnh lại nếu cần thiết.
                  </span>
                </div>

                <QuoteCard quote={pendingQuote} role="PROVIDER" />

                <div className={styles.actionToolsRow}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Edit3 size={14} />}
                    onClick={() => setShowReviseEditor((prev) => !prev)}
                  >
                    {showReviseEditor ? 'Đóng form chỉnh sửa' : 'Điều chỉnh báo giá'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Lịch sử báo giá ({quotes.length})
                  </Button>
                </div>

                {showReviseEditor && (
                  <div ref={reviseEditorRef} style={{ scrollMarginTop: 76 }}>
                    <QuoteEditorForm
                      mode="revise"
                      baseQuote={pendingQuote}
                      submitting={reviseQuoteMutation.isPending}
                      onCancel={() => setShowReviseEditor(false)}
                      onSubmitPayload={(payload) => handleCreateOrReviseQuote('revise', payload)}
                    />
                  </div>
                )}
              </>
            ) : (
              <QuoteEditorForm
                mode="initial"
                submitting={createQuoteMutation.isPending}
                onSubmitPayload={(payload) => handleCreateOrReviseQuote('initial', payload)}
              />
            )}
          </>
        )}

        {booking.status === 'IN_PROGRESS' && (
          <>
            <div className={styles.panelHeading}>
              <h2>Đang thực hiện sửa chữa</h2>
              <p>
                Thực hiện sửa chữa theo báo giá đã duyệt, điều chỉnh khi phát sinh và xác nhận hoàn
                thành khi xong việc.
              </p>
            </div>

            {quotesQuery.isLoading ? (
              <Skeleton height={220} width="100%" />
            ) : quotesQuery.isError && quotes.length === 0 ? (
              <ErrorState
                title="Không thể tải thông tin báo giá"
                description={normalizeApiError(quotesQuery.error).message}
                onRetry={() => void quotesQuery.refetch()}
              />
            ) : (
              <>
                {quotesQuery.isError && (
                  <div className={styles.attentionBanner} role="alert">
                    <Info size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                    <span>
                      Không thể làm mới báo giá ({normalizeApiError(quotesQuery.error).message}). Dữ
                      liệu bạn đang nhập vẫn được giữ.
                    </span>
                  </div>
                )}
                {pendingQuote && (
                  <>
                    <div className={styles.attentionBanner} role="alert">
                      <Info size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                      <span>
                        Báo giá phát sinh <strong>v{pendingQuote.version}</strong> đang chờ khách
                        duyệt. Báo giá <strong>v{acceptedQuote?.version ?? 1}</strong> vẫn đang áp
                        dụng.
                      </span>
                    </div>
                    <QuoteCard
                      quote={pendingQuote}
                      role="PROVIDER"
                      comparedAcceptedQuote={acceptedQuote}
                    />
                  </>
                )}

                {acceptedQuote && (
                  <>
                    {pendingQuote && (
                      <div className={styles.sectionDivider}>
                        <h3>Báo giá đang áp dụng</h3>
                      </div>
                    )}
                    <QuoteCard quote={acceptedQuote} role="PROVIDER" />
                  </>
                )}

                <div className={styles.actionToolsRow}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Edit3 size={14} />}
                    onClick={() => setShowReviseEditor((prev) => !prev)}
                  >
                    {showReviseEditor ? 'Đóng form điều chỉnh' : 'Điều chỉnh báo giá'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Lịch sử báo giá ({quotes.length})
                  </Button>
                </div>

                {showReviseEditor && (
                  <div ref={reviseEditorRef} style={{ scrollMarginTop: 76 }}>
                    <QuoteEditorForm
                      mode="revise"
                      baseQuote={pendingQuote ?? acceptedQuote}
                      submitting={reviseQuoteMutation.isPending}
                      onCancel={() => setShowReviseEditor(false)}
                      onSubmitPayload={(payload) => handleCreateOrReviseQuote('revise', payload)}
                    />
                  </div>
                )}

                <div className={styles.revertBox}>
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!canRollback || rollbackMutation.isPending}
                      leftIcon={<RotateCcw size={14} />}
                      onClick={() => setRollbackOpen(true)}
                    >
                      Quay về báo giá đã duyệt
                    </Button>
                  </div>
                  <small>
                    {canRollback
                      ? `Hủy bản phát sinh v${pendingQuote?.version ?? ''} đang chờ và tiếp tục với bản đã duyệt v${acceptedQuote?.version ?? ''}.`
                      : 'Chỉ khả dụng khi đang sửa chữa và có bản điều chỉnh đang chờ khách duyệt.'}
                  </small>
                </div>

                <div>
                  <Button
                    type="button"
                    size="lg"
                    fullWidth
                    disabled={!canComplete}
                    leftIcon={<CheckCircle2 size={17} />}
                    onClick={() => {
                      setCheckedItemIds([]);
                      setCompletionOpen(true);
                    }}
                  >
                    Hoàn thành sửa chữa
                  </Button>
                  {!canComplete && (
                    <p
                      style={{
                        fontSize: 12.5,
                        color: 'var(--subtext)',
                        marginTop: 6,
                      }}
                    >
                      Cần có báo giá đã được khách chấp nhận và không còn báo giá chờ duyệt trước
                      khi hoàn thành sửa chữa.
                    </p>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {booking.status === 'WAITING_PAYMENT' && (
          <>
            <div className={styles.panelHeading}>
              <h2>Đã hoàn thành công việc – Chờ xác nhận thanh toán</h2>
              <p>Khách hàng đang ở bước kiểm tra và thanh toán trực tiếp cho bạn.</p>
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
              <span>Tổng tiền cần thu</span>
              <strong>{activeTotalAmount != null ? formatVnd(activeTotalAmount) : '—'}</strong>
              <p>Chỉ nhấn xác nhận sau khi bạn đã thực tế nhận đủ số tiền từ khách hàng.</p>
            </div>

            {quotesQuery.isLoading ? (
              <Skeleton height={160} width="100%" />
            ) : (
              <>
                <div className={styles.paymentMethodField}>
                  <label htmlFor="provider-payment-method" className={styles.paymentMethodLabel}>
                    Phương thức nhận tiền
                  </label>
                  <select
                    id="provider-payment-method"
                    className={styles.paymentMethodSelect}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    disabled={confirmPaymentMutation.isPending}
                  >
                    <option value="CASH">Tiền mặt</option>
                    <option value="BANK_TRANSFER">Chuyển khoản</option>
                  </select>
                </div>

                <Button
                  type="button"
                  size="lg"
                  fullWidth
                  leftIcon={<CheckCircle2 size={18} />}
                  disabled={confirmPaymentMutation.isPending}
                  onClick={() => setConfirmPaymentOpen(true)}
                >
                  Xác nhận đã nhận tiền
                </Button>

                <div className={styles.actionToolsRow}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<History size={14} />}
                    onClick={() => setHistoryOpen(true)}
                  >
                    Lịch sử báo giá ({quotes.length})
                  </Button>
                </div>
              </>
            )}
          </>
        )}

        {canCancel && (
          <div className={styles.cancelZone}>
            <span style={{ fontSize: 13, color: 'var(--subtext)' }}>
              Nếu không thể tiếp tục thực hiện, bạn có thể hủy đơn trước bước chờ thanh toán.
            </span>
            <Button
              type="button"
              variant="danger"
              size="lg"
              className={styles.providerCancelButton}
              onClick={() => setCancelOpen(true)}
            >
              Hủy đơn
            </Button>
          </div>
        )}
      </section>

      <QuoteHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} quotes={quotes} />

      <ConfirmDialog
        open={rollbackOpen}
        title="Hủy báo giá phát sinh"
        description={
          pendingQuote && acceptedQuote
            ? `Hủy báo giá v${pendingQuote.version} đang chờ duyệt và quay lại sử dụng báo giá v${acceptedQuote.version} đã được khách chấp nhận?`
            : 'Hủy báo giá phát sinh đang chờ duyệt?'
        }
        confirmLabel="Xác nhận quay về"
        cancelLabel="Giữ nguyên"
        loading={rollbackMutation.isPending}
        onConfirm={() => void handleConfirmRollback()}
        onCancel={() => setRollbackOpen(false)}
      />

      <Modal
        open={completionOpen}
        onClose={() => setCompletionOpen(false)}
        title="Xác nhận hoàn thành sửa chữa"
        footer={
          <div style={{ display: 'flex', gap: 8, width: '100%', justifyContent: 'flex-end' }}>
            <Button
              type="button"
              variant="secondary"
              disabled={completeMutation.isPending}
              onClick={() => setCompletionOpen(false)}
            >
              Kiểm tra lại
            </Button>
            <Button
              type="button"
              loading={completeMutation.isPending}
              disabled={!allChecklistChecked}
              onClick={() => void handleConfirmComplete()}
            >
              Xác nhận hoàn thành
            </Button>
          </div>
        }
      >
        <p style={{ fontSize: 13.5, color: 'var(--subtext)', lineHeight: 1.5 }}>
          Xác nhận bạn đã thực hiện đầy đủ các hạng mục trong báo giá v{acceptedQuote?.version ?? 1}{' '}
          với tổng số tiền <strong>{formatVnd(acceptedQuote?.totalAmount)}</strong> trước khi chuyển
          đơn sang chờ thanh toán.
        </p>

        <div className={styles.checklist}>
          {acceptedItems.map((item) => {
            const checked = checkedItemIds.includes(item.id);
            return (
              <label key={item.id} className={styles.checklistRow}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setCheckedItemIds((prev) =>
                        prev.includes(item.id) ? prev : [...prev, item.id],
                      );
                    } else {
                      setCheckedItemIds((prev) => prev.filter((id) => id !== item.id));
                    }
                  }}
                />
                <span>
                  <strong>{item.name}</strong>
                  <span className={styles.checklistMeta}>
                    {item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'} · SL {item.quantity} ·{' '}
                    {formatVnd(item.amount)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </Modal>

      <ConfirmDialog
        open={cancelOpen}
        title="Hủy công việc cứu hộ"
        description="Bạn có chắc chắn muốn hủy đơn cứu hộ đang thực hiện này không?"
        confirmLabel="Xác nhận hủy đơn"
        cancelLabel="Tiếp tục công việc"
        variant="danger"
        loading={cancelMutation.isPending}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          setCancelOpen(false);
          setCancelReason('');
        }}
      >
        <div className={styles.cancelReasonWrap}>
          <label htmlFor="provider-job-cancel-reason" className={styles.cancelReasonLabel}>
            Lý do hủy đơn (không bắt buộc)
          </label>
          <input
            id="provider-job-cancel-reason"
            type="text"
            maxLength={300}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ví dụ: Gặp sự cố phương tiện không thể tiếp tục"
            className={styles.cancelReasonInput}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmPaymentOpen}
        title="Xác nhận đã nhận tiền"
        description={`Bạn xác nhận đã nhận ${activeTotalAmount != null ? formatVnd(activeTotalAmount) : 'số tiền thanh toán'} qua ${paymentMethod === 'CASH' ? 'tiền mặt' : 'chuyển khoản'}? Hành động này sẽ hoàn tất booking.`}
        confirmLabel="Đã nhận tiền"
        cancelLabel="Kiểm tra lại"
        loading={confirmPaymentMutation.isPending}
        onConfirm={() => void handleConfirmPayment()}
        onCancel={() => setConfirmPaymentOpen(false)}
      />

      <FlowChatWidget booking={booking} role="PROVIDER" />
    </div>
  );
}
