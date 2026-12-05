import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Navigation,
  Radar,
  Search,
  Star,
  Wrench,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Modal,
  Skeleton,
} from '@/components/ui';
import {
  useBookingDetail,
  useBookingOffers,
  useBookingRealtimeSync,
  useCancelBookingMutation,
  useSelectOfferMutation,
  useTriggerSearchRoundMutation,
} from '@/features/bookings/hooks/useBookingFlow';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import { useProviderReviews } from '@/features/provider/hooks/useProviderData';
import { FlowLayout } from '@/layouts/FlowLayout';
import { BOOKING_STATUS_META, type BookingOfferSummary } from '@/types/booking';
import { cn } from '@/utils/cn';
import styles from './BookingSearchingPage.module.css';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'];

function getRadiusForRound(
  round: number | null | undefined,
  serverRadius: number | null | undefined,
): number {
  if (typeof serverRadius === 'number' && serverRadius > 0) return serverRadius;
  switch (round) {
    case 2:
      return 6;
    case 3:
      return 10;
    default:
      return 3;
  }
}

function getNextRoundRadius(currentRound: number): number | null {
  if (currentRound === 1) return 6;
  if (currentRound === 2) return 10;
  return null;
}

function formatCurrency(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'Chưa báo';
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

function formatDistance(distanceM: number | null | undefined): string {
  if (distanceM == null || !Number.isFinite(distanceM)) return 'Chưa có';
  if (distanceM < 1000) return `${Math.round(distanceM)} m`;
  return `${(distanceM / 1000).toFixed(1)} km`;
}

function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function BookingSearchingPage() {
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

  const isSearching = booking?.status === 'SEARCHING';
  const {
    data: offers = [],
    isLoading: offersLoading,
    refetch: refetchOffers,
  } = useBookingOffers(bookingId, isSearching, shouldPollFallback);

  const searchRoundMutation = useTriggerSearchRoundMutation(bookingId ?? '');
  const selectOfferMutation = useSelectOfferMutation(bookingId ?? '');
  const cancelMutation = useCancelBookingMutation(bookingId ?? '');

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [selectedOffer, setSelectedOffer] = useState<BookingOfferSummary | null>(null);
  const [offerToConfirm, setOfferToConfirm] = useState<BookingOfferSummary | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const selectedProviderReviewsQuery = useProviderReviews(
    selectedOffer?.providerId,
    Boolean(selectedOffer?.providerId),
  );

  const countdownVerifiedForRef = useRef<string | null>(null);
  const searchLockRef = useRef(false);
  const selectLockRef = useRef(false);
  const cancelLockRef = useRef(false);

  useEffect(() => {
    if (!isSearching) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isSearching]);

  const nextSearchAvailableMs = booking?.nextSearchAvailableAt
    ? new Date(booking.nextSearchAvailableAt).getTime()
    : null;
  const remainingWaitSec =
    nextSearchAvailableMs != null && Number.isFinite(nextSearchAvailableMs)
      ? Math.max(0, Math.ceil((nextSearchAvailableMs - nowMs) / 1000))
      : null;

  // When display countdown reaches 0, ask Backend to confirm real canSearchAgain eligibility.
  useEffect(() => {
    if (
      !isSearching ||
      !booking?.nextSearchAvailableAt ||
      booking.canSearchAgain ||
      remainingWaitSec !== 0
    ) {
      return;
    }
    const tokenKey = `${booking.id}:${booking.searchRound}:${booking.nextSearchAvailableAt}`;
    if (countdownVerifiedForRef.current === tokenKey) return;
    countdownVerifiedForRef.current = tokenKey;
    void refetchBooking();
  }, [isSearching, booking, remainingWaitSec, refetchBooking]);

  if (bookingLoading) {
    return (
      <FlowLayout title="Đang tìm thợ" backTo="/customer/bookings" backLabel="Về Đơn của tôi">
        <div className={styles.stateWrap}>
          <Card padding="lg">
            <Skeleton height={22} width="45%" />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={280} width="100%" />
              <Skeleton height={44} width="100%" />
            </div>
          </Card>
        </div>
      </FlowLayout>
    );
  }

  if (bookingError || !booking) {
    return (
      <FlowLayout title="Chi tiết tìm thợ" backTo="/customer/bookings" backLabel="Về Đơn của tôi">
        <div className={styles.stateWrap}>
          <Card padding="lg">
            <ErrorState
              title="Không thể tải thông tin đơn cứu hộ"
              description={
                bookingErrObj
                  ? normalizeApiError(bookingErrObj).message
                  : 'Không tìm thấy đơn cứu hộ.'
              }
              onRetry={() => void refetchBooking()}
            />
          </Card>
        </div>
      </FlowLayout>
    );
  }

  if (booking.status !== 'SEARCHING') {
    const statusMeta = BOOKING_STATUS_META[booking.status];
    return (
      <FlowLayout
        title="Trạng thái đơn cứu hộ"
        backTo="/customer/bookings"
        backLabel="Về Đơn của tôi"
      >
        <div className={styles.stateWrap}>
          <Card padding="lg" className={styles.statusNoticeCard}>
            <div className={styles.statusHeaderRow}>
              <Badge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
              <span className={styles.statusCode}>Mã đơn: {booking.id}</span>
            </div>
            <h2 className={styles.statusNoticeTitle}>
              {booking.status === 'CANCELLED'
                ? 'Đơn cứu hộ này đã được hủy'
                : 'Đơn cứu hộ đã qua giai đoạn tìm thợ'}
            </h2>
            <p className={styles.statusNoticeDesc}>
              {booking.status === 'CANCELLED'
                ? 'Bạn có thể tạo yêu cầu cứu hộ mới bất kỳ lúc nào khi cần hỗ trợ.'
                : 'Trạng thái hiện tại được đồng bộ trực tiếp từ hệ thống. Vui lòng xem chi tiết trong mục Đơn của tôi.'}
            </p>
            <div className={styles.statusActions}>
              <Button onClick={() => navigate('/customer/bookings')}>Về Đơn của tôi</Button>
              {booking.status === 'CANCELLED' && (
                <Button variant="secondary" onClick={() => navigate('/customer/rescue')}>
                  Tạo yêu cầu mới
                </Button>
              )}
            </div>
          </Card>
        </div>
      </FlowLayout>
    );
  }

  const currentRound = booking.searchRound ?? 1;
  const currentRadiusKm = getRadiusForRound(currentRound, booking.searchRadiusKm);
  const nextRadiusKm = getNextRoundRadius(currentRound);
  const vehicleTitle =
    [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
    'Xe máy cứu hộ';

  const handleExpandSearch = async () => {
    if (searchLockRef.current || searchRoundMutation.isPending) return;
    if (!booking.canSearchAgain || nextRadiusKm == null) return;

    searchLockRef.current = true;
    setActionError(null);
    try {
      const res = await searchRoundMutation.mutateAsync(currentRound);
      toast.success(res.message || `Đã mở rộng tìm kiếm lên ${res.radiusKm} km`);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setActionError(apiErr.message);
      if (apiErr.status === 400 || apiErr.status === 409) {
        void refetchBooking();
        void refetchOffers();
      }
    } finally {
      searchLockRef.current = false;
    }
  };

  const acceptedOffers = offers.filter((offer) => offer.status === 'ACCEPTED');

  const handleConfirmSelectOffer = async () => {
    if (!offerToConfirm || selectLockRef.current || selectOfferMutation.isPending) return;
    if (offerToConfirm.status !== 'ACCEPTED') {
      setOfferToConfirm(null);
      setActionError('Đề xuất này không còn hợp lệ để lựa chọn.');
      void Promise.all([refetchBooking(), refetchOffers()]);
      return;
    }

    selectLockRef.current = true;
    setActionError(null);
    try {
      await selectOfferMutation.mutateAsync(offerToConfirm.offerId);
      setOfferToConfirm(null);
      setSelectedOffer(null);
      toast.success('Đã chọn thợ thành công! Đang chuyển sang theo dõi đơn.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setOfferToConfirm(null);
      setActionError(apiErr.message);
      toast.error(apiErr.message);
      if (
        apiErr.status === 400 ||
        apiErr.status === 409 ||
        apiErr.isTimeout ||
        apiErr.status === 0
      ) {
        void Promise.all([refetchBooking(), refetchOffers()]);
      }
    } finally {
      selectLockRef.current = false;
    }
  };

  const handleConfirmCancel = async () => {
    if (cancelLockRef.current || cancelMutation.isPending) return;
    cancelLockRef.current = true;
    setActionError(null);

    try {
      await cancelMutation.mutateAsync(cancelReason);
      setCancelOpen(false);
      toast.success('Đã hủy đơn cứu hộ');
      navigate('/customer', { replace: true });
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      setActionError(apiErr.message);
      if (apiErr.status === 409 || apiErr.status === 400) {
        void refetchBooking();
        void refetchOffers();
      }
    } finally {
      cancelLockRef.current = false;
    }
  };

  return (
    <FlowLayout
      title="Đang tìm thợ"
      backTo="/customer/bookings"
      backLabel="Về Đơn của tôi"
      fullBleed
    >
      <div className={styles.searchScreen}>
        <div className={styles.flowStepBar} aria-label="Tiến trình cứu hộ">
          {FLOW_STEPS.map((label, idx) => (
            <div key={label} className={cn(styles.flowStep, idx === 0 && styles.flowStepNow)}>
              <span className={styles.stepNode}>{idx + 1}</span>
              <span className={styles.stepCaption}>{label}</span>
            </div>
          ))}
        </div>

        <div className={styles.searchLayout}>
          <MotoFixMap
            marker={{ latitude: booking.latitude, longitude: booking.longitude }}
            radiusKm={currentRadiusKm}
            controlsPlacement="bottom-left"
            className={styles.searchMap}
          />

          <div className={styles.searchBanner} role="status">
            {offers.length > 0 ? (
              <CheckCircle2 size={20} className={styles.bannerGoodIcon} aria-hidden="true" />
            ) : (
              <Search size={20} className={styles.bannerSpinIcon} aria-hidden="true" />
            )}
            <div>
              <strong className={styles.bannerTitle}>
                {offers.length > 0 ? 'Đã có thợ phản hồi' : 'Đang kết nối thợ sửa xe'}
              </strong>
              <small className={styles.bannerSub}>
                Vòng {currentRound}/3 · Phạm vi {currentRadiusKm} km
                {shouldPollFallback ? ' · Đang đồng bộ dự phòng' : ''}
              </small>
            </div>
          </div>

          <section
            className={cn(styles.searchSheet, sheetExpanded && styles.searchSheetExpanded)}
            aria-label="Thông tin tìm thợ sửa xe"
          >
            <button
              type="button"
              className={styles.sheetHandle}
              onClick={() => setSheetExpanded((prev) => !prev)}
              aria-label={sheetExpanded ? 'Thu gọn bảng tìm thợ' : 'Mở rộng bảng tìm thợ'}
            >
              <span className={styles.handlePill} aria-hidden="true" />
              <span className={styles.handleChevron} aria-hidden="true">
                {sheetExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </span>
            </button>

            <div className={styles.sheetHeader}>
              <div className={styles.sheetTitleRow}>
                <div className={styles.sheetHeadingCopy}>
                  <h2>{offers.length > 0 ? 'Thợ đã đồng ý' : 'Đang tìm thợ...'}</h2>
                  <small>
                    {vehicleTitle} · {booking.address || 'Theo tọa độ GPS'}
                  </small>
                </div>

                <button
                  type="button"
                  className={styles.quietCancel}
                  disabled={cancelMutation.isPending}
                  onClick={() => setCancelOpen(true)}
                >
                  Hủy đơn
                </button>
              </div>
            </div>

            <div className={styles.sheetContent}>
              <div className={styles.sheetBooking}>
                <div className={styles.sheetBookingHead}>
                  <b>
                    <ClipboardList size={15} aria-hidden="true" />
                    <span>Yêu cầu của bạn</span>
                  </b>
                  <button
                    type="button"
                    className={styles.inlineBtnLink}
                    onClick={() => setSummaryOpen(true)}
                  >
                    Xem lại <ChevronRight size={14} />
                  </button>
                </div>
                <p className={styles.sheetBookingDesc}>
                  {vehicleTitle} · {booking.problemDescription}
                </p>
              </div>

              <div className={styles.searchStats}>
                <div className={styles.searchStat}>
                  <strong>{booking.totalProviders ?? 0}</strong>
                  <small>Thợ đã được gửi yêu cầu</small>
                </div>
                <div className={cn(styles.searchStat, offers.length > 0 && styles.searchStatGood)}>
                  <strong>{offers.length}</strong>
                  <small>Thợ đã đồng ý</small>
                </div>
              </div>

              {actionError && (
                <div className={styles.errorAlert} role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{actionError}</span>
                </div>
              )}

              <div className={styles.searchRoundBox}>
                <div className={styles.roundRow}>
                  <span className={styles.roundLabel}>
                    <Radar size={15} aria-hidden="true" />
                    <span>
                      Vòng {currentRound}/3 ({currentRadiusKm} km)
                    </span>
                  </span>
                  {nextRadiusKm != null && remainingWaitSec != null && remainingWaitSec > 0 && (
                    <span className={styles.countdownBadge}>
                      <Clock size={13} aria-hidden="true" />
                      <span>Mở rộng sau {formatCountdown(remainingWaitSec)}</span>
                    </span>
                  )}
                </div>

                {offers.length === 0 && nextRadiusKm != null && (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={!booking.canSearchAgain || searchRoundMutation.isPending}
                    loading={searchRoundMutation.isPending}
                    onClick={() => void handleExpandSearch()}
                  >
                    {booking.canSearchAgain
                      ? `Mở rộng bán kính lên ${nextRadiusKm} km`
                      : `Chờ hết thời gian để mở rộng lên ${nextRadiusKm} km`}
                  </Button>
                )}

                {offers.length === 0 && nextRadiusKm == null && (
                  <div className={styles.maxRoundNotice}>
                    <p>
                      Đã quét tới bán kính tối đa 10 km nhưng chưa có thợ đồng ý. Bạn có thể tiếp
                      tục chờ phản hồi hoặc hủy đơn.
                    </p>
                    <Button
                      variant="danger"
                      size="sm"
                      fullWidth
                      onClick={() => setCancelOpen(true)}
                    >
                      Hủy đơn cứu hộ
                    </Button>
                  </div>
                )}
              </div>

              {offersLoading ? (
                <div className={styles.offerSkeletons}>
                  <Skeleton height={86} width="100%" />
                </div>
              ) : acceptedOffers.length > 0 ? (
                <>
                  <div className={styles.sheetSubhead}>
                    <b>Danh sách thợ đã đồng ý</b>
                    <Badge tone="info">{acceptedOffers.length} thợ</Badge>
                  </div>

                  <div className={styles.offerList}>
                    {acceptedOffers.map((offer) => {
                      const providerName = offer.fullName || offer.businessName || 'Thợ MotoFix';
                      const routeMinutes =
                        offer.routeDurationSeconds != null
                          ? Math.max(1, Math.round(offer.routeDurationSeconds / 60))
                          : null;

                      return (
                        <article key={offer.offerId} className={styles.offerCard}>
                          <div className={styles.offerHead}>
                            <Avatar name={providerName} src={offer.avatarUrl} size="md" />
                            <div className={styles.offerIdentity}>
                              <strong className={styles.offerName}>{providerName}</strong>
                              {offer.businessName && offer.fullName && (
                                <span className={styles.offerBusiness}>{offer.businessName}</span>
                              )}
                              <div className={styles.ratingLine}>
                                <Star size={13} className={styles.starIcon} aria-hidden="true" />
                                <span>
                                  {offer.ratingAvg != null ? offer.ratingAvg.toFixed(1) : 'Mới'} ·{' '}
                                  {offer.ratingCount} đánh giá · {formatDistance(offer.distanceM)}
                                </span>
                              </div>
                            </div>
                            <Badge tone="success">Đồng ý</Badge>
                          </div>

                          <div className={styles.offerMetrics}>
                            <div className={styles.etaColumn}>
                              {offer.estimatedArrivalMinutes != null && (
                                <span className={styles.metricLine}>
                                  <Clock size={13} aria-hidden="true" />
                                  <span>Thợ dự kiến: {offer.estimatedArrivalMinutes} phút</span>
                                </span>
                              )}
                              {routeMinutes != null && (
                                <span className={styles.metricLine}>
                                  <Navigation size={13} aria-hidden="true" />
                                  <span>Lộ trình Mapbox: ~{routeMinutes} phút</span>
                                </span>
                              )}
                            </div>

                            <strong className={styles.priceRange}>
                              {formatCurrency(offer.estimatedMin)} –{' '}
                              {formatCurrency(offer.estimatedMax)}
                            </strong>
                          </div>

                          {offer.note && (
                            <p className={styles.offerNote} title={offer.note}>
                              Ghi chú: {offer.note}
                            </p>
                          )}

                          <div className={styles.offerActions}>
                            <Button
                              variant="secondary"
                              size="sm"
                              fullWidth
                              onClick={() => setSelectedOffer(offer)}
                            >
                              Xem chi tiết
                            </Button>
                            <Button
                              size="sm"
                              fullWidth
                              onClick={() => setOfferToConfirm(offer)}
                              disabled={selectOfferMutation.isPending}
                            >
                              Chọn thợ
                            </Button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className={styles.waitingOffers}>
                  <span className={styles.waitingRing} aria-hidden="true">
                    <Wrench size={20} />
                  </span>
                  <div>
                    <b>Đang chờ thợ phản hồi</b>
                    <p>
                      {(booking.totalProviders ?? 0) > 0
                        ? `Yêu cầu đã được gửi đến ${booking.totalProviders} thợ phù hợp trong bán kính ${currentRadiusKm} km.`
                        : `Hiện chưa có thợ trực tuyến khả dụng trong bán kính ${currentRadiusKm} km.`}
                    </p>
                  </div>
                </div>
              )}

              <div className={styles.sheetFooterLink}>
                <Link to="/customer/bookings">Về trang Đơn của tôi</Link>
              </div>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        title="Chi tiết yêu cầu cứu hộ"
        footer={<Button onClick={() => setSummaryOpen(false)}>Đóng</Button>}
      >
        <div className={styles.summaryModalList}>
          <div className={styles.summaryRow}>
            <span>Mã đơn</span>
            <strong>{booking.id}</strong>
          </div>
          <div className={styles.summaryRow}>
            <span>Xe cần sửa</span>
            <strong>{vehicleTitle}</strong>
          </div>
          <div className={styles.summaryRow}>
            <span>Biển số</span>
            <strong>{booking.vehicleLicensePlate || 'Chưa cung cấp'}</strong>
          </div>
          <div className={styles.summaryRow}>
            <span>Mô tả sự cố</span>
            <strong>{booking.problemDescription}</strong>
          </div>
          <div className={styles.summaryRow}>
            <span>Vị trí cứu hộ</span>
            <strong>{booking.address || `${booking.latitude}, ${booking.longitude}`}</strong>
          </div>
          {booking.media && booking.media.length > 0 && (
            <div className={styles.summaryMediaSection}>
              <span className={styles.summaryMediaTitle}>
                Ảnh / video đính kèm ({booking.media.length})
              </span>
              <div className={styles.summaryMediaGrid}>
                {booking.media.map((m, idx) =>
                  m.type === 'IMAGE' ? (
                    <a
                      key={`${m.url}-${idx}`}
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.summaryMediaTile}
                    >
                      <img src={m.url} alt={`Ảnh sự cố ${idx + 1}`} />
                    </a>
                  ) : (
                    <a
                      key={`${m.url}-${idx}`}
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.summaryVideoLink}
                    >
                      Xem video {idx + 1}
                    </a>
                  ),
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(selectedOffer)}
        onClose={() => setSelectedOffer(null)}
        title="Thông tin thợ đã đồng ý"
        footer={
          <div style={{ display: 'flex', gap: 8, width: '100%', justifyContent: 'flex-end' }}>
            <Button variant="secondary" onClick={() => setSelectedOffer(null)}>
              Đóng
            </Button>
            {selectedOffer && selectedOffer.status === 'ACCEPTED' && (
              <Button
                onClick={() => {
                  const target = selectedOffer;
                  setSelectedOffer(null);
                  setOfferToConfirm(target);
                }}
              >
                Chọn thợ này
              </Button>
            )}
          </div>
        }
      >
        {selectedOffer && (
          <div className={styles.summaryModalList}>
            <div className={styles.summaryRow}>
              <span>Họ tên thợ</span>
              <strong>{selectedOffer.fullName || 'Chưa cập nhật'}</strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Cơ sở sửa xe</span>
              <strong>{selectedOffer.businessName || 'Thợ tự do'}</strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Đánh giá</span>
              <strong>
                {selectedOffer.ratingAvg != null
                  ? `${selectedOffer.ratingAvg.toFixed(1)} / 5`
                  : 'Chưa có'}{' '}
                ({selectedOffer.ratingCount} lượt)
              </strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Khoảng cách đường bộ</span>
              <strong>{formatDistance(selectedOffer.distanceM)}</strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Thời gian lộ trình Mapbox</span>
              <strong>
                {selectedOffer.routeDurationSeconds != null
                  ? `~${Math.max(1, Math.round(selectedOffer.routeDurationSeconds / 60))} phút`
                  : 'Chưa có'}
              </strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Thời gian dự kiến thợ báo</span>
              <strong>
                {selectedOffer.estimatedArrivalMinutes != null
                  ? `${selectedOffer.estimatedArrivalMinutes} phút`
                  : 'Chưa báo'}
              </strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Khoảng giá dự kiến</span>
              <strong>
                {formatCurrency(selectedOffer.estimatedMin)} –{' '}
                {formatCurrency(selectedOffer.estimatedMax)}
              </strong>
            </div>
            <div className={styles.summaryRow}>
              <span>Ghi chú của thợ</span>
              <strong>{selectedOffer.note || 'Không có ghi chú'}</strong>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                paddingTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 13.5, color: 'var(--text)' }}>
                Đánh giá gần đây của khách hàng
              </strong>
              {selectedProviderReviewsQuery.isLoading ? (
                <Skeleton height={54} width="100%" />
              ) : selectedProviderReviewsQuery.isError ? (
                <span style={{ fontSize: 12.5, color: 'var(--subtext)' }}>
                  Không thể tải đánh giá của thợ lúc này.
                </span>
              ) : (selectedProviderReviewsQuery.data?.length ?? 0) === 0 ? (
                <span style={{ fontSize: 12.5, color: 'var(--subtext)' }}>
                  Thợ chưa có đánh giá nào từ khách hàng.
                </span>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(selectedProviderReviewsQuery.data ?? []).slice(0, 3).map((rev) => (
                    <div
                      key={rev.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        backgroundColor: '#f8fafc',
                        fontSize: 12.5,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <strong>{rev.customerName || 'Khách hàng'}</strong>
                        <span style={{ color: '#f59e0b', fontWeight: 700 }}>{rev.rating}/5 ★</span>
                      </div>
                      <p style={{ margin: 0, color: 'var(--text)' }}>
                        {rev.comment?.trim() || 'Khách hàng không để lại nhận xét.'}
                      </p>
                      <span style={{ fontSize: 11.5, color: 'var(--subtext)' }}>
                        {formatBackendDateTime(rev.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(offerToConfirm)}
        title="Xác nhận chọn thợ"
        description={
          offerToConfirm
            ? `Bạn muốn chọn ${offerToConfirm.fullName || offerToConfirm.businessName || 'thợ này'} thực hiện đơn cứu hộ? Sau khi xác nhận, hệ thống sẽ kết nối trực tiếp hai bên.`
            : ''
        }
        confirmLabel="Xác nhận chọn thợ"
        cancelLabel="Xem lại danh sách"
        loading={selectOfferMutation.isPending}
        onConfirm={() => void handleConfirmSelectOffer()}
        onCancel={() => setOfferToConfirm(null)}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Hủy đơn cứu hộ"
        description="Bạn có chắc chắn muốn hủy yêu cầu cứu hộ đang tìm thợ này không?"
        confirmLabel="Xác nhận hủy đơn"
        cancelLabel="Tiếp tục tìm thợ"
        variant="danger"
        loading={cancelMutation.isPending}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => {
          setCancelOpen(false);
          setCancelReason('');
        }}
      >
        <div className={styles.cancelReasonWrap}>
          <label htmlFor="cancel-reason-input" className={styles.cancelReasonLabel}>
            Lý do hủy đơn (không bắt buộc)
          </label>
          <input
            id="cancel-reason-input"
            type="text"
            maxLength={300}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ví dụ: Đã tự xử lý được sự cố"
            className={styles.cancelReasonInput}
          />
        </div>
      </ConfirmDialog>
    </FlowLayout>
  );
}
