import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ImagePlus, MapPin, RefreshCw, Send, Share2, Trash2 } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { queryKeys } from '@/api/queryKeys';
import { Button, Card, Input, Select } from '@/components/ui';
import { getActiveBookingApi } from '@/features/bookings/api/bookingApi';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useCreateBookingMutation } from '@/features/bookings/hooks/useBookingFlow';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import {
  confirmedLocationSchema,
  rescueDetailsSchema,
  type RescueDetailsFormValues,
} from '@/features/bookings/schemas/createBookingSchema';
import {
  useRescueDraftStore,
  type DraftMediaItem,
} from '@/features/bookings/stores/rescueDraftStore';
import {
  MAX_BOOKING_MEDIA_FILES,
  splitMediaIntoBatches,
  uploadMediaApi,
  validateBookingMediaFile,
} from '@/features/media/api/mediaApi';
import { MediaLightbox, MediaThumbnail } from '@/features/media/components/MediaLightbox';
import { useVehicles } from '@/features/vehicles/hooks/useVehicles';
import { FlowLayout } from '@/layouts/FlowLayout';
import { analytics } from '@/services/analytics';
import { useAuthStore } from '@/stores/authStore';
import type { UploadedMedia } from '@/types/media';
import { resolveActiveRole } from '@/utils/roles';
import styles from './RescueDetailsPage.module.css';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RescueDetailsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  const { data: activeBooking } = useActiveBooking();
  const { data: vehicles = [] } = useVehicles();
  const createBookingMutation = useCreateBookingMutation();

  const confirmedLocation = useRescueDraftStore((s) => s.confirmedLocation);
  const selectedVehicleId = useRescueDraftStore((s) => s.selectedVehicleId);
  const draftBrand = useRescueDraftStore((s) => s.vehicleBrand);
  const draftModel = useRescueDraftStore((s) => s.vehicleModel);
  const draftPlate = useRescueDraftStore((s) => s.vehicleLicensePlate);
  const draftProblem = useRescueDraftStore((s) => s.problemDescription);
  const mediaItems = useRescueDraftStore((s) => s.mediaItems);

  const setVehicleFields = useRescueDraftStore((s) => s.setVehicleFields);
  const setProblemDescription = useRescueDraftStore((s) => s.setProblemDescription);
  const addMediaItems = useRescueDraftStore((s) => s.addMediaItems);
  const updateMediaItem = useRescueDraftStore((s) => s.updateMediaItem);
  const removeMediaItem = useRescueDraftStore((s) => s.removeMediaItem);
  const clearDraft = useRescueDraftStore((s) => s.clearDraft);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submitLockRef = useRef(false);

  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [submitPhase, setSubmitPhase] = useState<'idle' | 'uploading' | 'creating'>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const previewIndex = mediaItems.findIndex((item) => item.id === previewId);
  const previews = mediaItems.map((item) => ({
    url: item.previewUrl,
    type: item.mediaType,
    label: item.label,
    localPreview: Boolean(item.file),
  }));

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RescueDetailsFormValues>({
    resolver: zodResolver(rescueDetailsSchema),
    defaultValues: {
      vehicleBrand: draftBrand,
      vehicleModel: draftModel,
      vehicleLicensePlate: draftPlate,
      problemDescription: draftProblem,
    },
  });

  const watchedBrand = watch('vehicleBrand');
  const watchedModel = watch('vehicleModel');
  const watchedPlate = watch('vehicleLicensePlate');
  const watchedProblem = watch('problemDescription');

  useEffect(() => {
    setVehicleFields({
      vehicleBrand: watchedBrand ?? '',
      vehicleModel: watchedModel ?? '',
      vehicleLicensePlate: watchedPlate ?? '',
    });
  }, [watchedBrand, watchedModel, watchedPlate, setVehicleFields]);

  useEffect(() => {
    setProblemDescription(watchedProblem ?? '');
  }, [watchedProblem, setProblemDescription]);

  if (activeBooking) {
    const target =
      activeBooking.status === 'SEARCHING'
        ? `/customer/bookings/${activeBooking.id}`
        : '/customer/bookings';
    return <Navigate to={target} replace />;
  }

  if (!confirmedLocation) {
    return <Navigate to="/customer/rescue" replace />;
  }

  const savedVehicleOptions = [
    { value: '', label: '— Tự nhập thông tin xe —' },
    ...vehicles.map((v) => ({
      value: v.id,
      label: `${v.brand} ${v.model}${v.licensePlate ? ` · ${v.licensePlate}` : ''}`,
    })),
  ];

  const handleSavedVehicleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const vehicleId = event.target.value;
    setVehicleFields({ selectedVehicleId: vehicleId });

    if (!vehicleId) return;

    const chosen = vehicles.find((v) => v.id === vehicleId);
    if (!chosen) return;

    setValue('vehicleBrand', chosen.brand, { shouldValidate: true });
    setValue('vehicleModel', chosen.model, { shouldValidate: true });
    setValue('vehicleLicensePlate', chosen.licensePlate ?? '', { shouldValidate: true });
  };

  const handleFilesSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    setMediaNotice(null);
    const incoming = Array.from(fileList);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    const currentCount = useRescueDraftStore.getState().mediaItems.length;
    const remainingSlots = MAX_BOOKING_MEDIA_FILES - currentCount;

    if (remainingSlots <= 0) {
      setMediaNotice(`Mỗi đơn chỉ hỗ trợ tối đa ${MAX_BOOKING_MEDIA_FILES} tệp ảnh hoặc video.`);
      return;
    }

    const errorsList: string[] = [];
    const accepted: Array<{ file: File; mediaType: 'IMAGE' | 'VIDEO' }> = [];

    for (const file of incoming) {
      if (accepted.length >= remainingSlots) {
        errorsList.push(
          `Đã đạt giới hạn tối đa ${MAX_BOOKING_MEDIA_FILES} tệp; các tệp dư đã được bỏ qua.`,
        );
        break;
      }
      const check = validateBookingMediaFile(file);
      if (!check.valid) {
        errorsList.push(`${file.name}: ${check.message}`);
      } else {
        accepted.push({ file, mediaType: check.mediaType });
      }
    }

    if (accepted.length > 0) {
      addMediaItems(accepted);
    }

    if (errorsList.length > 0) {
      setMediaNotice(errorsList[0]);
    }
  };

  const uploadBatchItems = async (itemsToUpload: DraftMediaItem[]): Promise<boolean> => {
    const uploadable = itemsToUpload.filter(
      (item): item is DraftMediaItem & { file: File } => Boolean(item.file),
    );
    const batches = splitMediaIntoBatches(uploadable);

    for (const batch of batches) {
      for (const item of batch) {
        updateMediaItem(item.id, { status: 'uploading', progress: 0, error: undefined });
      }

      try {
        const uploadedList = await uploadMediaApi(
          batch.map((item) => item.file),
          {
            onProgress: (pct) => {
              for (const item of batch) {
                updateMediaItem(item.id, { progress: pct });
              }
            },
          },
        );

        batch.forEach((item, index) => {
          const uploaded = uploadedList[index];
          if (uploaded?.url) {
            updateMediaItem(item.id, {
              status: 'uploaded',
              progress: 100,
              uploaded,
              error: undefined,
            });
          } else {
            updateMediaItem(item.id, {
              status: 'error',
              progress: 0,
              error: 'Không nhận được đường dẫn media từ máy chủ.',
            });
          }
        });
      } catch (err) {
        const message = normalizeApiError(err).message;
        for (const item of batch) {
          updateMediaItem(item.id, {
            status: 'error',
            progress: 0,
            error: message,
          });
        }
        return false;
      }
    }

    return !useRescueDraftStore
      .getState()
      .mediaItems.some((item) => item.status === 'error' || item.status === 'pending');
  };

  const handleRetryMediaItem = async (item: DraftMediaItem) => {
    if (submitPhase !== 'idle' || submitLockRef.current) return;
    setSubmitError(null);
    await uploadBatchItems([item]);
  };

  const recoverExistingActiveBooking = async (): Promise<boolean> => {
    try {
      const existing = await getActiveBookingApi();
      if (existing) {
        queryClient.setQueryData(queryKeys.bookings.active(user?.id, activeRole), existing);
        clearDraft();
        const target =
          existing.status === 'SEARCHING'
            ? `/customer/bookings/${existing.id}`
            : '/customer/bookings';
        toast.info('Đơn cứu hộ của bạn đã tồn tại. Đang chuyển đến đơn hiện tại.');
        navigate(target, { replace: true });
        return true;
      }
    } catch {
      // Ignore secondary lookup error and surface original message below
    }
    return false;
  };

  const onSubmit = async (values: RescueDetailsFormValues) => {
    if (submitLockRef.current || submitPhase !== 'idle') return;

    const locCheck = confirmedLocationSchema.safeParse(confirmedLocation);
    if (!locCheck.success) {
      setSubmitError('Vị trí cứu hộ chưa hợp lệ. Vui lòng chọn lại vị trí.');
      return;
    }

    submitLockRef.current = true;
    setSubmitError(null);

    try {
      const pendingItems = useRescueDraftStore
        .getState()
        .mediaItems.filter((item) => item.status !== 'uploaded');

      if (pendingItems.length > 0) {
        setSubmitPhase('uploading');
        const allUploaded = await uploadBatchItems(pendingItems);
        if (!allUploaded) {
          setSubmitError(
            'Một số tệp ảnh/video tải lên thất bại. Bạn có thể bấm thử lại từng tệp lỗi hoặc xóa trước khi gửi.',
          );
          return;
        }
      }

      const uploadedMedia: UploadedMedia[] = useRescueDraftStore
        .getState()
        .mediaItems.map((item) => item.uploaded)
        .filter((m): m is UploadedMedia => Boolean(m?.url && m?.type));

      setSubmitPhase('creating');

      const created = await createBookingMutation.mutateAsync({
        address: locCheck.data.address,
        latitude: locCheck.data.latitude,
        longitude: locCheck.data.longitude,
        vehicleBrand: values.vehicleBrand.trim(),
        vehicleModel: values.vehicleModel.trim(),
        vehicleLicensePlate: values.vehicleLicensePlate?.trim() || undefined,
        problemDescription: values.problemDescription.trim(),
        media: uploadedMedia,
      });

      analytics.trackBookingCreated(created.id, {
        hasMedia: uploadedMedia.length > 0,
        mediaCount: uploadedMedia.length,
        usedSavedVehicle: Boolean(selectedVehicleId),
      });
      clearDraft();
      toast.success('Đã gửi yêu cầu cứu hộ');
      navigate(`/customer/bookings/${created.id}`, { replace: true });
    } catch (err) {
      const apiError = normalizeApiError(err);

      if (apiError.status === 409) {
        const recovered = await recoverExistingActiveBooking();
        if (recovered) return;
      }

      if (apiError.isTimeout || apiError.isNetworkError || apiError.status === 0) {
        const recovered = await recoverExistingActiveBooking();
        if (recovered) return;
        setSubmitError(
          'Mất kết nối hoặc quá thời gian chờ phản hồi từ máy chủ. Đã kiểm tra nhưng chưa thấy đơn được tạo, bạn có thể thử gửi lại.',
        );
        return;
      }

      setSubmitError(apiError.message);
    } finally {
      submitLockRef.current = false;
      setSubmitPhase('idle');
    }
  };

  const isBusy = submitPhase !== 'idle';
  const problemLength = (watchedProblem ?? '').length;

  return (
    <FlowLayout
      title="Thông tin xe và sự cố"
      backTo="/customer/rescue"
      backLabel="Quay lại chọn vị trí"
    >
      <div className={styles.wrap}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>BƯỚC 2 / 2</span>
          <h1 className={styles.title}>Thông tin xe và sự cố</h1>
          <p className={styles.subtitle}>Mô tả ngắn gọn để thợ chuẩn bị dụng cụ phù hợp.</p>
        </div>

        <div className={styles.locationChip}>
          <MapPin size={18} className={styles.chipIcon} aria-hidden="true" />
          <div className={styles.chipCopy}>
            <span className={styles.chipLabel}>Vị trí cứu hộ đã xác nhận</span>
            <strong className={styles.chipAddress}>{confirmedLocation.address}</strong>
          </div>
          <div className={styles.chipActions}>
            <button
              type="button"
              className={styles.shareLocationBtn}
              onClick={async () => {
                const res = await shareRescueLocation(confirmedLocation);
                if (res === 'copied') toast.success('Đã sao chép vị trí cứu hộ.');
                else if (res === 'error') toast.error('Không thể chia sẻ vị trí lúc này.');
              }}
            >
              <Share2 size={14} aria-hidden="true" />
              <span>Chia sẻ</span>
            </button>
            <Link to="/customer/rescue" className={styles.changeLocationLink}>
              Đổi vị trí
            </Link>
          </div>
        </div>

        <Card padding="lg">
          {submitError && (
            <div className={styles.errorAlert} role="alert">
              <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
            <Select
              label="Chọn xe đã lưu"
              options={savedVehicleOptions}
              value={selectedVehicleId}
              disabled={isBusy}
              onChange={handleSavedVehicleChange}
              hint={
                vehicles.length === 0
                  ? 'Bạn chưa lưu xe nào. Hãy nhập trực tiếp thông tin xe bên dưới.'
                  : 'Chọn nhanh xe từ danh sách hoặc tự nhập thông tin xe khác.'
              }
            />

            <div className={styles.gridTwo}>
              <Input
                label="Hãng xe"
                placeholder="Ví dụ: Honda"
                required
                maxLength={100}
                disabled={isBusy}
                error={errors.vehicleBrand?.message}
                {...register('vehicleBrand')}
              />

              <Input
                label="Dòng xe"
                placeholder="Ví dụ: Vision"
                required
                maxLength={100}
                disabled={isBusy}
                error={errors.vehicleModel?.message}
                {...register('vehicleModel')}
              />
            </div>

            <Input
              label="Biển số xe"
              placeholder="Ví dụ: 59X2-123.45"
              maxLength={30}
              disabled={isBusy}
              hint="Tùy chọn, tối đa 30 ký tự"
              error={errors.vehicleLicensePlate?.message}
              {...register('vehicleLicensePlate')}
            />

            <div className={styles.fieldGroup}>
              <div className={styles.labelRow}>
                <label htmlFor="rescue-problem-input" className={styles.label}>
                  Mô tả sự cố <span className={styles.req}>*</span>
                </label>
                <span className={styles.charCount}>{problemLength}/2000</span>
              </div>
              <textarea
                id="rescue-problem-input"
                rows={4}
                maxLength={2000}
                disabled={isBusy}
                placeholder="Ví dụ: Xe tắt máy đột ngột giữa đường, bấm đề không nổ..."
                className={styles.textarea}
                {...register('problemDescription')}
              />
              {errors.problemDescription?.message && (
                <p className={styles.fieldError} role="alert">
                  {errors.problemDescription.message}
                </p>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.labelRow}>
                <span className={styles.label}>
                  Ảnh / video sự cố <span className={styles.optionalNote}>(không bắt buộc)</span>
                </span>
                <span className={styles.charCount}>
                  {mediaItems.length}/{MAX_BOOKING_MEDIA_FILES} tệp
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                multiple
                disabled={isBusy || mediaItems.length >= MAX_BOOKING_MEDIA_FILES}
                onChange={handleFilesSelected}
                className={styles.hiddenFileInput}
                id="rescue-media-files"
              />

              <label
                htmlFor="rescue-media-files"
                className={styles.uploadDropzone}
                aria-disabled={isBusy || mediaItems.length >= MAX_BOOKING_MEDIA_FILES}
              >
                <ImagePlus size={20} className={styles.uploadIcon} aria-hidden="true" />
                <div>
                  <strong>Thêm ảnh hoặc video hiện trường</strong>
                  <small>Ảnh JPG/PNG/WebP tối đa 5 MB · Video MP4/MOV/WebM tối đa 50 MB</small>
                </div>
              </label>

              {mediaNotice && (
                <div className={styles.errorAlert} role="alert">
                  <AlertCircle size={16} className={styles.alertIcon} aria-hidden="true" />
                  <span>{mediaNotice}</span>
                </div>
              )}

              {mediaItems.length > 0 && (
                <ul className={styles.mediaList}>
                  {mediaItems.map((item, index) => (
                    <li key={item.id} className={styles.mediaCard}>
                      <button
                        type="button"
                        className={styles.mediaThumb}
                        aria-label={`Xem trước ${item.label}`}
                        onClick={() => setPreviewId(item.id)}
                      >
                        <MediaThumbnail item={previews[index]} index={index} />
                      </button>

                      <div className={styles.mediaMeta}>
                        <strong className={styles.mediaName}>{item.label}</strong>
                        <span className={styles.mediaSub}>
                          {item.file ? `${formatFileSize(item.file.size)} · ` : ''}
                          {item.status === 'uploaded'
                            ? 'Đã tải lên'
                            : item.status === 'uploading'
                              ? `Đang tải lên ${item.progress}%`
                              : item.status === 'error'
                                ? item.error || 'Tải lên thất bại'
                                : 'Sẵn sàng tải lên khi gửi'}
                        </span>
                        {item.status === 'uploading' && (
                          <div className={styles.progressTrack} aria-label="Tiến độ tải tệp">
                            <div
                              className={styles.progressFill}
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className={styles.mediaActions}>
                        {item.status === 'error' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<RefreshCw size={13} />}
                            disabled={isBusy}
                            onClick={() => void handleRetryMediaItem(item)}
                          >
                            Thử lại
                          </Button>
                        )}
                        <button
                          type="button"
                          className={styles.removeMediaBtn}
                          disabled={isBusy}
                          onClick={() => removeMediaItem(item.id)}
                          aria-label={`Xóa tệp ${item.label}`}
                          title="Xóa tệp"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {previewIndex >= 0 && (
                <MediaLightbox
                  items={previews}
                  index={previewIndex}
                  onSelect={(index) => setPreviewId(mediaItems[index].id)}
                  onClose={() => setPreviewId(null)}
                />
              )}
            </div>

            <Button
              type="submit"
              size="lg"
              fullWidth
              loading={isBusy}
              leftIcon={<Send size={17} />}
            >
              {submitPhase === 'uploading'
                ? 'Đang tải ảnh/video lên...'
                : submitPhase === 'creating'
                  ? 'Đang gửi yêu cầu cứu hộ...'
                  : 'Gửi yêu cầu cứu hộ'}
            </Button>
          </form>
        </Card>
      </div>
    </FlowLayout>
  );
}
