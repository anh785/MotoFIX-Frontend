import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { queryKeys } from '@/api/queryKeys';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
} from '@/components/ui';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { MediaGallery } from '@/features/media/components/MediaLightbox';
import { getAcceptedOfferDetailApi } from '../api/providerApi';
import {
  useAcceptedOfferDetail,
  useAcceptOfferMutation,
  useIncomingOfferDetail,
  useRejectOfferMutation,
} from '../hooks/useProviderData';
import { acceptOfferSchema, type AcceptOfferFormValues } from '../schemas/offerResponseSchema';
import { broadcastProviderSync } from '../services/providerTabSync';
import {
  formatCountdownSeconds,
  formatDateTimeShort,
  formatDistanceMeters,
  formatIntegerWithDots,
  formatRouteDuration,
  formatVnd,
  parseBackendDateTime,
  parseFormattedDigits,
} from '../utils/offerFormat';
import styles from './ProviderOfferDetailPage.module.css';

export interface ProviderOfferDetailPageProps {
  mode: 'incoming' | 'accepted';
}

export function ProviderOfferDetailPage({ mode }: ProviderOfferDetailPageProps) {
  const { offerId } = useParams<{ offerId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  const wsStatus = useWebSocketStatus();
  const shouldPollFallback = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  const incomingQuery = useIncomingOfferDetail(offerId, mode === 'incoming', shouldPollFallback);
  const acceptedQuery = useAcceptedOfferDetail(offerId, mode === 'accepted', shouldPollFallback);

  const activeQuery = mode === 'accepted' ? acceptedQuery : incomingQuery;
  const offer = activeQuery.data;

  const acceptMutation = useAcceptOfferMutation(offerId ?? '');
  const rejectMutation = useRejectOfferMutation(offerId ?? '');

  const [composeOpen, setComposeOpen] = useState(false);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectNoteError, setRejectNoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const submitLockRef = useRef(false);
  const acceptFormRef = useRef<HTMLFormElement | null>(null);

  const {
    control,
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<AcceptOfferFormValues>({
    resolver: zodResolver(acceptOfferSchema),
  });

  useEffect(() => {
    if (!composeOpen) return;
    const raf = window.requestAnimationFrame(() => {
      acceptFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [composeOpen]);

  const minWatch = watch('estimatedMin');
  const maxWatch = watch('estimatedMax');

  useEffect(() => {
    if (!offer || offer.status !== 'PENDING') return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offer]);

  const expiresMs = offer?.status === 'PENDING' ? parseBackendDateTime(offer.expiresAt) : null;
  const remainingSec =
    expiresMs != null ? Math.max(0, Math.ceil((expiresMs - nowMs) / 1000)) : null;
  const isLocallyExpired = offer?.status === 'PENDING' && remainingSec === 0;

  useEffect(() => {
    if (isLocallyExpired) {
      void activeQuery.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocallyExpired]);

  const invalidateAllOfferCaches = () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.provider.incomingOffers(user?.id, activeRole),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.provider.acceptedOffers(user?.id, activeRole),
    });
  };

  const onAcceptSubmit = async (values: AcceptOfferFormValues) => {
    if (!offerId || submitLockRef.current || acceptMutation.isPending) return;
    submitLockRef.current = true;
    setActionError(null);

    try {
      await acceptMutation.mutateAsync({
        estimatedMin: Number(values.estimatedMin),
        estimatedMax: Number(values.estimatedMax),
        estimatedArrivalMinutes: Number(values.estimatedArrivalMinutes),
        note: values.note?.trim() || undefined,
      });

      toast.success('Đã đồng ý nhận yêu cầu cứu hộ');
      navigate(`/provider/accepted-offers/${offerId}`, { replace: true });
    } catch (err) {
      const apiErr = normalizeApiError(err);

      // Timeout / network abort recovery: check if Backend actually accepted the offer
      if (apiErr.isTimeout || apiErr.isNetworkError || apiErr.status === 0) {
        try {
          const acceptedCheck = await getAcceptedOfferDetailApi(offerId);
          if (acceptedCheck && acceptedCheck.status === 'ACCEPTED') {
            invalidateAllOfferCaches();
            if (user?.id) {
              broadcastProviderSync({
                type: 'OFFER_RESPONDED',
                userId: user.id,
                offerId,
                decision: 'ACCEPTED',
              });
            }
            toast.info('Yêu cầu đã được chấp nhận trước khi mất kết nối. Đang chuyển trang.');
            navigate(`/provider/accepted-offers/${offerId}`, { replace: true });
            return;
          }
        } catch {
          // Offer was not accepted yet -> keep form editable with retry notice
        }
      }

      if (apiErr.status === 404 || apiErr.status === 400 || apiErr.status === 409) {
        invalidateAllOfferCaches();
        void activeQuery.refetch();
      }
      setActionError(apiErr.message);
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleConfirmReject = async () => {
    if (!offerId || submitLockRef.current || rejectMutation.isPending) return;
    const trimmed = rejectNote.trim();
    if (trimmed.length > 500) {
      setRejectNoteError('Ghi chú tối đa 500 ký tự.');
      return;
    }

    setRejectNoteError(null);
    setActionError(null);
    submitLockRef.current = true;

    try {
      await rejectMutation.mutateAsync({ note: trimmed || undefined });
      setRejectConfirmOpen(false);
      toast.success('Đã từ chối yêu cầu cứu hộ');
      navigate('/provider', { replace: true });
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setRejectConfirmOpen(false);
      setActionError(apiErr.message);
      if (apiErr.status === 404 || apiErr.status === 400 || apiErr.status === 409) {
        invalidateAllOfferCaches();
        void activeQuery.refetch();
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  if (activeQuery.isLoading) {
    return (
      <div className={styles.wrap}>
        <Skeleton height={22} width="26%" />
        <Card padding="lg">
          <Skeleton height={340} width="100%" />
        </Card>
      </div>
    );
  }

  if (activeQuery.isError || !offer) {
    const apiErr = activeQuery.error ? normalizeApiError(activeQuery.error) : null;
    const isNotFound = apiErr?.status === 404 || !offer;

    return (
      <div className={styles.wrap}>
        <Link to="/provider" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Về danh sách yêu cầu</span>
        </Link>

        <Card padding="lg">
          {isNotFound ? (
            <EmptyState
              icon={<XCircle size={28} />}
              title="Yêu cầu cứu hộ không còn hiệu lực"
              description="Offer này có thể đã hết hạn, bạn đã phản hồi, hoặc khách hàng đã hủy đơn / chọn thợ khác."
              action={
                <Link to="/provider">
                  <Button>Quay lại Trang chủ</Button>
                </Link>
              }
            />
          ) : (
            <ErrorState
              title="Không thể tải chi tiết yêu cầu"
              description={apiErr?.message ?? 'Đã có lỗi xảy ra.'}
              onRetry={() => void activeQuery.refetch()}
            />
          )}
        </Card>
      </div>
    );
  }

  const vehicleTitle =
    [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') || 'Xe máy cần cứu hộ';
  const distanceLabel = formatDistanceMeters(offer.distanceM);
  const etaLabel = formatRouteDuration(offer.routeDurationSeconds);
  const hasCoords = isValidCoordinate(offer.latitude, offer.longitude);
  const mediaList = Array.isArray(offer.media) ? offer.media : [];
  const isPending = offer.status === 'PENDING' && !isLocallyExpired;

  return (
    <div className={styles.wrap}>
      <Link
        to={mode === 'accepted' ? '/provider/bookings' : '/provider'}
        className={styles.backLink}
      >
        <ArrowLeft size={16} />
        <span>{mode === 'accepted' ? 'Về Đơn của tôi' : 'Về danh sách yêu cầu'}</span>
      </Link>

      <h2 className={styles.pageTitle}>Chi tiết yêu cầu cứu hộ</h2>
      <div className={styles.grid}>
        <div className={styles.leftCol}>
          <Card padding="lg">
            <div className={styles.topMetaRow}>
              <Badge
                tone={offer.status === 'ACCEPTED' ? 'success' : isPending ? 'warning' : 'danger'}
                dot
              >
                {offer.status === 'ACCEPTED'
                  ? 'Đã đồng ý · Chờ khách chọn'
                  : isPending
                    ? 'Đang chờ phản hồi'
                    : 'Không còn hiệu lực'}
              </Badge>
              <span className={styles.codeSub}>Mã offer: {offer.offerId}</span>
            </div>

            <h3 className={styles.vehicleTitle}>{vehicleTitle}</h3>

            <div className={styles.infoList}>
              <div className={styles.infoRow}>
                <span>Biển số xe</span>
                <strong>{offer.vehicleLicensePlate || 'Chưa cung cấp'}</strong>
              </div>
              <div className={styles.infoRow}>
                <span>Mô tả sự cố</span>
                <strong>{offer.problemDescription || '—'}</strong>
              </div>
              <div className={styles.infoRow}>
                <span>Địa chỉ cứu hộ</span>
                <strong>{offer.address || 'Theo tọa độ GPS của khách'}</strong>
              </div>
              <div className={styles.infoRow}>
                <span>Khoảng cách đường bộ</span>
                <strong>{distanceLabel ?? 'Đang cập nhật'}</strong>
              </div>
              {etaLabel && (
                <div className={styles.infoRow}>
                  <span>Thời gian di chuyển ước tính</span>
                  <strong>{etaLabel}</strong>
                </div>
              )}
              {offer.sentAt && (
                <div className={styles.infoRow}>
                  <span>Nhận yêu cầu lúc</span>
                  <strong>{formatDateTimeShort(offer.sentAt)}</strong>
                </div>
              )}
              {offer.status === 'PENDING' && remainingSec != null && (
                <div className={styles.infoRow}>
                  <span>Thời gian hiệu lực</span>
                  <strong className={styles.countdownStrong}>
                    {remainingSec > 0
                      ? `Còn ${formatCountdownSeconds(remainingSec)}`
                      : 'Đã hết hạn'}
                  </strong>
                </div>
              )}
            </div>

            <h3 className={styles.mapHeading}>Vị trí cần cứu hộ</h3>
            <div className={styles.mapBox}>
              <MotoFixMap
                marker={
                  hasCoords
                    ? { latitude: offer.latitude as number, longitude: offer.longitude as number }
                    : null
                }
              />
            </div>
          </Card>

          <Card padding="md">
            <h3 className={styles.sectionTitle}>Ảnh / video sự cố</h3>
            {mediaList.length === 0 ? (
              <p className={styles.mediaEmpty}>
                <ImageIcon size={16} aria-hidden="true" />
                <span>Khách hàng chưa đính kèm ảnh hoặc video cho yêu cầu này.</span>
              </p>
            ) : (
              <MediaGallery items={mediaList} />
            )}
          </Card>
        </div>

        <aside className={styles.asideCard}>
          <Card padding="lg">
            {actionError && (
              <div className={styles.alertError} role="alert" style={{ marginBottom: 12 }}>
                <AlertCircle size={16} aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            {isPending ? (
              !composeOpen ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <span className={styles.eyebrow}>BƯỚC 1 / 2 · PHẢN HỒI</span>
                    <h3 className={styles.decisionTitle}>Bạn có nhận yêu cầu này?</h3>
                    <p className={styles.decisionDesc}>
                      Xem kỹ vị trí, tình trạng xe và hình ảnh trước khi gửi mức giá dự kiến cho
                      khách hàng.
                    </p>
                  </div>

                  <div className={styles.actionRow}>
                    <Button
                      variant="danger"
                      fullWidth
                      disabled={acceptMutation.isPending || rejectMutation.isPending}
                      onClick={() => setRejectConfirmOpen(true)}
                    >
                      Từ chối
                    </Button>
                    <Button
                      fullWidth
                      rightIcon={<ArrowRight size={16} />}
                      disabled={acceptMutation.isPending || rejectMutation.isPending}
                      onClick={() => {
                        setActionError(null);
                        setComposeOpen(true);
                      }}
                    >
                      Đồng ý
                    </Button>
                  </div>
                </div>
              ) : (
                <form
                  ref={acceptFormRef}
                  style={{ scrollMarginTop: 80 }}
                  className={styles.acceptForm}
                  onSubmit={handleSubmit(onAcceptSubmit)}
                  noValidate
                >
                  <div>
                    <span className={styles.eyebrow}>BƯỚC 2 / 2 · THÔNG TIN DỰ KIẾN</span>
                    <h3 className={styles.decisionTitle}>Nhập giá & thời gian dự kiến</h3>
                  </div>

                  <div className={styles.priceGrid}>
                    <Controller
                      control={control}
                      name="estimatedMin"
                      render={({ field }) => (
                        <Input
                          label="Giá từ (VNĐ)"
                          placeholder="Ví dụ: 150.000"
                          type="text"
                          inputMode="numeric"
                          required
                          disabled={acceptMutation.isPending}
                          error={errors.estimatedMin?.message}
                          name={field.name}
                          ref={field.ref}
                          onBlur={field.onBlur}
                          value={formatIntegerWithDots(field.value)}
                          onChange={(e) =>
                            field.onChange(parseFormattedDigits(e.target.value) ?? undefined)
                          }
                        />
                      )}
                    />
                    <Controller
                      control={control}
                      name="estimatedMax"
                      render={({ field }) => (
                        <Input
                          label="Giá đến (VNĐ)"
                          placeholder="Ví dụ: 300.000"
                          type="text"
                          inputMode="numeric"
                          required
                          disabled={acceptMutation.isPending}
                          error={errors.estimatedMax?.message}
                          name={field.name}
                          ref={field.ref}
                          onBlur={field.onBlur}
                          value={formatIntegerWithDots(field.value)}
                          onChange={(e) =>
                            field.onChange(parseFormattedDigits(e.target.value) ?? undefined)
                          }
                        />
                      )}
                    />
                  </div>

                  {Number(minWatch) > 0 && Number(maxWatch) >= Number(minWatch) && (
                    <div className={styles.pricePreview}>
                      Khoảng dự kiến gửi khách: <strong>{formatVnd(Number(minWatch))}</strong> –{' '}
                      <strong>{formatVnd(Number(maxWatch))}</strong>
                    </div>
                  )}

                  <Input
                    label="Thời gian dự kiến đến (phút)"
                    placeholder="Ví dụ: 15"
                    hint={
                      etaLabel
                        ? `Thời gian di chuyển dự kiến theo lộ trình: ${etaLabel}`
                        : undefined
                    }
                    type="number"
                    min={1}
                    max={240}
                    required
                    disabled={acceptMutation.isPending}
                    error={errors.estimatedArrivalMinutes?.message}
                    {...register('estimatedArrivalMinutes')}
                  />

                  <div className={styles.fieldGroup}>
                    <label htmlFor="offer-accept-note" className={styles.label}>
                      Dự đoán sự cố & ghi chú (tùy chọn)
                    </label>
                    <textarea
                      id="offer-accept-note"
                      rows={3}
                      maxLength={500}
                      disabled={acceptMutation.isPending}
                      placeholder="Ví dụ: Mang sẵn săm dự phòng và kích nổ bình..."
                      className={styles.textarea}
                      {...register('note')}
                    />
                    {errors.note?.message && (
                      <span className={styles.fieldError}>{errors.note.message}</span>
                    )}
                  </div>

                  <p className={styles.disclaimer}>
                    Giá ước tính chỉ mang tính tham khảo giúp khách lựa chọn. Báo giá chính thức sẽ
                    được lập và xác nhận sau khi bạn kiểm tra xe trực tiếp.
                  </p>

                  <div className={styles.actionRow}>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={acceptMutation.isPending}
                      onClick={() => setComposeOpen(false)}
                    >
                      Quay lại
                    </Button>
                    <Button
                      type="submit"
                      fullWidth
                      loading={acceptMutation.isPending}
                      leftIcon={<Check size={16} />}
                    >
                      Xác nhận đồng ý
                    </Button>
                  </div>
                </form>
              )
            ) : offer.status === 'ACCEPTED' ? (
              <div className={styles.resultBox}>
                <span className={styles.resultIcon} aria-hidden="true">
                  <CheckCircle2 size={22} />
                </span>
                <h3 className={styles.decisionTitle}>Đã đồng ý nhận yêu cầu</h3>
                <p className={styles.decisionDesc}>
                  Bạn đang chờ khách hàng chọn thợ. Công việc chính thức chỉ xuất hiện ở Đơn của tôi
                  sau khi khách xác nhận chọn bạn.
                </p>

                <div className={styles.infoList}>
                  <div className={styles.infoRow}>
                    <span>Khoảng giá dự kiến</span>
                    <strong>
                      {formatVnd(offer.estimatedMin)} – {formatVnd(offer.estimatedMax)}
                    </strong>
                  </div>
                  <div className={styles.infoRow}>
                    <span>Dự kiến đến</span>
                    <strong>{offer.estimatedArrivalMinutes ?? '—'} phút</strong>
                  </div>
                  {offer.note && (
                    <div className={styles.infoRow}>
                      <span>Ghi chú</span>
                      <strong>{offer.note}</strong>
                    </div>
                  )}
                </div>

                <Link to="/provider">
                  <Button variant="secondary" fullWidth>
                    Về danh sách yêu cầu
                  </Button>
                </Link>
              </div>
            ) : (
              <div className={styles.resultBox}>
                <span className={styles.resultIcon} aria-hidden="true">
                  <Clock size={22} />
                </span>
                <h3 className={styles.decisionTitle}>Yêu cầu đã hết hiệu lực</h3>
                <p className={styles.decisionDesc}>
                  Offer này đã hết thời gian phản hồi hoặc không còn nhận xử lý.
                </p>
                <Link to="/provider">
                  <Button variant="secondary" fullWidth>
                    Về Trang chủ
                  </Button>
                </Link>
              </div>
            )}
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={rejectConfirmOpen}
        title="Từ chối yêu cầu cứu hộ"
        description="Bạn có chắc chắn muốn từ chối yêu cầu cứu hộ này?"
        confirmLabel="Xác nhận từ chối"
        cancelLabel="Quay lại"
        variant="danger"
        loading={rejectMutation.isPending}
        onConfirm={() => void handleConfirmReject()}
        onCancel={() => {
          setRejectConfirmOpen(false);
          setRejectNoteError(null);
        }}
      >
        <div className={styles.fieldGroup} style={{ marginTop: 10 }}>
          <label htmlFor="reject-offer-note" className={styles.label}>
            Ghi chú từ chối (tùy chọn)
          </label>
          <textarea
            id="reject-offer-note"
            rows={2}
            maxLength={500}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Ví dụ: Đang xa khu vực hoặc bận việc khác..."
            className={styles.textarea}
          />
          {rejectNoteError && <span className={styles.fieldError}>{rejectNoteError}</span>}
        </div>
      </ConfirmDialog>
    </div>
  );
}
