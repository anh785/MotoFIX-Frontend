import { useEffect, useRef, useState, type PointerEvent } from 'react';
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
  Share2,
  Star,
  Wrench,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { Avatar, Badge, Button, ConfirmDialog, Modal, Skeleton } from '@/components/ui';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import { parseBackendDateTime } from '@/features/provider/utils/offerFormat';
import {
  useBookingOffers,
  useCancelBookingMutation,
  useSelectOfferMutation,
  useTriggerSearchRoundMutation,
} from '@/features/bookings/hooks/useBookingFlow';
import {
  MechanicIdentity,
  RescueRequestDialog,
} from '@/features/bookings/components/RescueRequestDialog';
import { FlowLayout } from '@/layouts/FlowLayout';
import { analytics } from '@/services/analytics';
import type { ActiveBooking, BookingOfferSummary } from '@/types/booking';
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

export interface BookingSearchingPageProps {
  booking: ActiveBooking;
  shouldPollFallback: boolean;
  onRefetchBooking: () => void | Promise<unknown>;
}

export function BookingSearchingPage({
  booking,
  shouldPollFallback,
  onRefetchBooking: refetchBooking,
}: BookingSearchingPageProps) {
  const bookingId = booking.id;
  const navigate = useNavigate();

  const isSearching = booking.status === 'SEARCHING';
  const {
    data: offers = [],
    isLoading: offersLoading,
    refetch: refetchOffers,
  } = useBookingOffers(bookingId, isSearching, shouldPollFallback);

  const searchRoundMutation = useTriggerSearchRoundMutation(bookingId ?? '');
  const selectOfferMutation = useSelectOfferMutation(bookingId ?? '');
  const cancelMutation = useCancelBookingMutation(bookingId ?? '');

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const sheetDrag = useRef<{ id: number; y: number; height: number } | null>(null);
  const draggedSheet = useRef(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [selectedOffer, setSelectedOffer] = useState<BookingOfferSummary | null>(null);
  const [offerToConfirm, setOfferToConfirm] = useState<BookingOfferSummary | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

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
    ? parseBackendDateTime(booking.nextSearchAvailableAt)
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

  const startSheetDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const sheet = sheetRef.current;
    if (!sheet) return;

    draggedSheet.current = false;
    sheetDrag.current = {
      id: event.pointerId,
      y: event.clientY,
      height: sheet.getBoundingClientRect().height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveSheet = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = sheetDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    const delta = drag.y - event.clientY;
    if (!draggedSheet.current && Math.abs(delta) < 6) return;
    draggedSheet.current = true;
    setDragHeight(Math.max(0, drag.height + delta));
  };

  const endSheetDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = sheetDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (
      event.type === 'pointerup' &&
      draggedSheet.current &&
      Math.abs(drag.y - event.clientY) >= 28
    ) {
      setSheetExpanded(drag.y > event.clientY);
    }
    sheetDrag.current = null;
    setDragHeight(null);
  };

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
      const nextRound = res.searchRound ?? currentRound + 1;
      analytics.trackSearch(
        {
          searchType: 'provider_expand',
          searchRound: nextRound,
          radiusKm: res.radiusKm,
        },
        `search_expand:${bookingId}:${nextRound}`,
      );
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
      analytics.trackProviderSelected(bookingId, offerToConfirm.offerId, {
        searchRound: currentRound,
        acceptedOffersCount: acceptedOffers.length,
      });
      setOfferToConfirm(null);
      setSelectedOffer(null);
      toast.success('Đã chọn thợ thành công! Đang chuyển sang theo dõi đơn.');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setOfferToConfirm(null);
      setActionError(apiErr.message);
      toast.error(apiErr.message, { id: `customer-select-offer-err-${apiErr.status}` });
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

  const handleShareLocation = async () => {
    const result = await shareRescueLocation({
      address: booking.address,
      latitude: booking.latitude,
      longitude: booking.longitude,
    });
    if (result === 'copied') {
      toast.success('Đã sao chép vị trí cứu hộ vào bộ nhớ tạm.');
    } else if (result === 'error') {
      toast.error('Không thể chia sẻ vị trí lúc này.');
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
            ref={sheetRef}
            className={cn(
              styles.searchSheet,
              sheetExpanded && styles.searchSheetExpanded,
              dragHeight != null && styles.sheetDragging,
            )}
            style={dragHeight != null ? { height: dragHeight } : undefined}
            aria-label="Thông tin tìm thợ sửa xe"
          >
            <button
              type="button"
              className={styles.sheetHandle}
              onPointerDown={startSheetDrag}
              onPointerMove={moveSheet}
              onPointerUp={endSheetDrag}
              onPointerCancel={endSheetDrag}
              onLostPointerCapture={endSheetDrag}
              onClick={(event) => {
                if (event.detail === 0 || !draggedSheet.current) setSheetExpanded((prev) => !prev);
                draggedSheet.current = false;
              }}
              aria-controls="booking-search-results"
              aria-expanded={sheetExpanded}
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

                <Button
                  type="button"
                  variant="danger"
                  className={styles.cancelButton}
                  disabled={cancelMutation.isPending}
                  onClick={() => setCancelOpen(true)}
                >
                  Hủy đơn
                </Button>
              </div>
            </div>

            <div className={styles.sheetContent} id="booking-search-results">
              <div className={styles.sheetBooking}>
                <div className={styles.sheetBookingHead}>
                  <b>
                    <ClipboardList size={15} aria-hidden="true" />
                    <span>Yêu cầu của bạn</span>
                  </b>
                  <div className={styles.sheetBookingActions}>
                    <button
                      type="button"
                      className={styles.inlineBtnLink}
                      onClick={() => void handleShareLocation()}
                    >
                      <Share2 size={13} aria-hidden="true" /> Chia sẻ vị trí
                    </button>
                    <button
                      type="button"
                      className={styles.inlineBtnLink}
                      onClick={() => setSummaryOpen(true)}
                    >
                      Xem lại <ChevronRight size={14} />
                    </button>
                  </div>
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
                      {booking.currentRoundCandidatesCount != null
                        ? ` · Lượt này: ${booking.currentRoundCandidatesCount} thợ`
                        : ''}
                    </span>
                  </span>
                  {nextRadiusKm != null && remainingWaitSec != null && remainingWaitSec > 0 ? (
                    <span className={styles.countdownBadge}>
                      <Clock size={13} aria-hidden="true" />
                      <span>Mở rộng sau {formatCountdown(remainingWaitSec)}</span>
                    </span>
                  ) : nextRadiusKm != null &&
                    booking.canSearchAgain &&
                    booking.currentRoundCandidatesCount != null &&
                    booking.currentRoundCandidatesCount < 5 ? (
                    <span className={styles.instantExpandBadge}>
                      Dưới 5 thợ · Có thể mở rộng ngay
                    </span>
                  ) : null}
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
                      const providerName = offer.businessName || offer.fullName || 'Thợ MotoFix';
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

      <RescueRequestDialog
        booking={booking}
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
      />

      <Modal
        open={Boolean(selectedOffer)}
        onClose={() => setSelectedOffer(null)}
        title="Chi tiết thợ sửa xe"
        wide
        footer={
          selectedOffer?.status === 'ACCEPTED' && (
            <Button
              fullWidth
              size="lg"
              onClick={() => {
                setSelectedOffer(null);
                setOfferToConfirm(selectedOffer);
              }}
            >
              Chọn thợ này
            </Button>
          )
        }
      >
        {selectedOffer && (
          <div className={styles.mechanicDialog}>
            <MechanicIdentity
              name={selectedOffer.businessName || selectedOffer.fullName}
              businessName={null}
              avatarUrl={selectedOffer.avatarUrl}
              ratingAvg={selectedOffer.ratingAvg}
              ratingCount={selectedOffer.ratingCount}
            />
            <dl className={styles.mechanicMetrics}>
              <div>
                <dt>Thời gian dự kiến đến</dt>
                <dd>
                  {selectedOffer.estimatedArrivalMinutes != null
                    ? `${selectedOffer.estimatedArrivalMinutes} phút`
                    : 'Chưa báo'}
                </dd>
              </div>
              <div>
                <dt>Khoảng cách đường bộ</dt>
                <dd>{formatDistance(selectedOffer.distanceM)}</dd>
              </div>
              <div className={styles.mechanicPrice}>
                <dt>Khoảng giá dự kiến</dt>
                <dd>
                  {selectedOffer.estimatedMin != null && selectedOffer.estimatedMax != null
                    ? `${formatCurrency(selectedOffer.estimatedMin)} – ${formatCurrency(selectedOffer.estimatedMax)}`
                    : 'Chưa báo'}
                </dd>
              </div>
            </dl>
            <div className={styles.mechanicNote}>
              <h3>Dự đoán sự cố và ghi chú của thợ</h3>
              <p>{selectedOffer.note || 'Thợ chưa thêm ghi chú.'}</p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(offerToConfirm)}
        title="Xác nhận chọn thợ"
        description={
          offerToConfirm
            ? `Bạn muốn chọn ${offerToConfirm.businessName || offerToConfirm.fullName || 'thợ này'} thực hiện đơn cứu hộ? Sau khi xác nhận, hệ thống sẽ kết nối trực tiếp hai bên.`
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
