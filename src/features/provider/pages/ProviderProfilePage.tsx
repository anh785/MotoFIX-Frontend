import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  LocateFixed,
  MapPin,
  Search,
  ShieldCheck,
  Star,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap, type MapCoordinate } from '@/components/map/MotoFixMap';
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, Skeleton } from '@/components/ui';
import { isMapboxPermanentGeocodingEnabled } from '@/config/mapbox';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import {
  uploadProviderDocumentApi,
  validateProviderDocumentFile,
} from '@/features/media/api/mediaApi';
import { getMyProviderDocumentSignedUrlApi } from '@/features/provider/api/providerApi';
import {
  forwardGeocode,
  isValidCoordinate,
  reverseGeocode,
  type GeocodingResult,
} from '@/services/mapboxGeocoding';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import {
  useProviderProfile,
  useRegisterProviderMutation,
  useUpdateProviderProfileMutation,
} from '../hooks/useProviderData';
import {
  providerProfileSchema,
  type ProviderProfileFormValues,
} from '../schemas/providerProfileSchema';
import styles from './ProviderProfilePage.module.css';

const APPROVAL_META = {
  PENDING: { label: 'Đang chờ duyệt', tone: 'warning' as const },
  APPROVED: { label: 'Đã phê duyệt', tone: 'success' as const },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' as const },
};

export function ProviderProfilePage() {
  const sessionUser = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(sessionUser);
  const accountPath = activeRole === 'PROVIDER' ? '/provider/account' : '/customer/account';

  const { data: profile, isLoading, isError, error, refetch } = useProviderProfile();
  const { data: activeBooking } = useActiveBooking();

  const registerMutation = useRegisterProviderMutation();
  const updateMutation = useUpdateProviderProfileMutation();

  const isExisting = Boolean(profile);
  const hydratedProfileIdRef = useRef<string | null>(null);

  const [baseCoord, setBaseCoord] = useState<MapCoordinate | null>(null);
  const [idDocUrl, setIdDocUrl] = useState<string>('');
  const [licenseDocUrl, setLicenseDocUrl] = useState<string>('');
  const [idDocPreviewUrl, setIdDocPreviewUrl] = useState<string | null>(null);
  const [licenseDocPreviewUrl, setLicenseDocPreviewUrl] = useState<string | null>(null);
  const idDocPreviewRef = useRef<string | null>(null);
  const licenseDocPreviewRef = useRef<string | null>(null);
  const [idDocName, setIdDocName] = useState<string>('');
  const [licenseDocName, setLicenseDocName] = useState<string>('');
  const [uploadingField, setUploadingField] = useState<'id' | 'license' | null>(null);
  const [openingDocField, setOpeningDocField] = useState<'id' | 'license' | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searchingAddr, setSearchingAddr] = useState(false);
  const [gpsLocating, setGpsLocating] = useState(false);
  const reverseAbortRef = useRef<AbortController | null>(null);
  const reverseSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchSeqRef = useRef(0);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false);
  const pendingValuesRef = useRef<ProviderProfileFormValues | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ProviderProfileFormValues>({
    resolver: zodResolver(providerProfileSchema),
    defaultValues: {
      businessName: '',
      address: '',
      serviceRadiusKm: 5,
    },
  });

  useEffect(() => {
    if (!profile) return;
    if (hydratedProfileIdRef.current !== profile.id || !isDirty) {
      hydratedProfileIdRef.current = profile.id;
      reset({
        businessName: profile.businessName ?? '',
        address: profile.address ?? '',
        serviceRadiusKm: profile.serviceRadiusKm ?? 5,
      });
      if (
        profile.baseLat != null &&
        profile.baseLng != null &&
        isValidCoordinate(profile.baseLat, profile.baseLng)
      ) {
        setBaseCoord({ latitude: profile.baseLat, longitude: profile.baseLng });
      }
      setIdDocUrl(profile.idDocumentUrl ?? '');
      setLicenseDocUrl(profile.businessLicenseUrl ?? '');
      setSearchText(profile.address ?? '');
    }
  }, [profile, isDirty, reset]);

  const handleUploadDoc = async (event: ChangeEvent<HTMLInputElement>, kind: 'id' | 'license') => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationMsg = validateProviderDocumentFile(file);
    if (validationMsg) {
      setDocError(validationMsg);
      return;
    }

    setDocError(null);
    setUploadingField(kind);
    try {
      const uploaded = await uploadProviderDocumentApi(file);
      const objectPath = uploaded.objectPath;
      if (!objectPath) {
        setDocError('Không nhận được đường dẫn tệp tải lên từ máy chủ.');
        return;
      }
      const nextPreviewUrl = URL.createObjectURL(file);
      if (kind === 'id') {
        if (idDocPreviewRef.current) URL.revokeObjectURL(idDocPreviewRef.current);
        idDocPreviewRef.current = nextPreviewUrl;
        setIdDocPreviewUrl(nextPreviewUrl);
        setIdDocUrl(objectPath);
        setIdDocName(file.name);
      } else {
        if (licenseDocPreviewRef.current) URL.revokeObjectURL(licenseDocPreviewRef.current);
        licenseDocPreviewRef.current = nextPreviewUrl;
        setLicenseDocPreviewUrl(nextPreviewUrl);
        setLicenseDocUrl(objectPath);
        setLicenseDocName(file.name);
      }
      toast.success(
        kind === 'id' ? 'Đã tải lên giấy tờ tùy thân' : 'Đã tải lên giấy phép kinh doanh',
      );
    } catch (err) {
      setDocError(normalizeApiError(err).message);
    } finally {
      setUploadingField(null);
    }
  };

  useEffect(() => {
    return () => {
      if (idDocPreviewRef.current) URL.revokeObjectURL(idDocPreviewRef.current);
      if (licenseDocPreviewRef.current) URL.revokeObjectURL(licenseDocPreviewRef.current);
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const handleViewDoc = async (kind: 'id' | 'license') => {
    const localPreview = kind === 'id' ? idDocPreviewUrl : licenseDocPreviewUrl;
    if (localPreview) {
      window.open(localPreview, '_blank', 'noopener,noreferrer');
      return;
    }

    const storedPath = (kind === 'id' ? idDocUrl : licenseDocUrl).trim();
    if (!storedPath) return;

    if (!storedPath.startsWith('provider-documents/')) {
      setDocError(
        'Giấy tờ này sử dụng định dạng đường dẫn cũ chưa được xác minh qua kho bảo mật. Vui lòng tải lại ảnh mới.',
      );
      return;
    }

    setDocError(null);
    setOpeningDocField(kind);
    try {
      const { url } = await getMyProviderDocumentSignedUrlApi(
        kind === 'id' ? 'id-document' : 'business-license',
      );
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setDocError(normalizeApiError(err).message);
    } finally {
      setOpeningDocField(null);
    }
  };

  const handleMapSelect = async (coord: MapCoordinate) => {
    setBaseCoord(coord);
    setSubmitError(null);
    const seq = ++reverseSeqRef.current;
    reverseAbortRef.current?.abort();
    const controller = new AbortController();
    reverseAbortRef.current = controller;
    try {
      const resolved = await reverseGeocode(coord.latitude, coord.longitude, {
        permanent: isMapboxPermanentGeocodingEnabled(),
        signal: controller.signal,
      });
      if (seq !== reverseSeqRef.current || controller.signal.aborted) return;
      if (resolved?.address) {
        setValue('address', resolved.address, { shouldDirty: true, shouldValidate: true });
        setSearchText(resolved.address);
      }
    } catch {
      if (seq !== reverseSeqRef.current || controller.signal.aborted) return;
      toast.info(
        'Đã ghi nhận tọa độ trên bản đồ. Bạn có thể tự nhập địa chỉ cơ sở nếu tra cứu bản đồ tạm gián đoạn.',
        { id: 'provider-reverse-geocode-fallback' },
      );
    }
  };

  const handleSearchAddress = async () => {
    const q = searchText.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const seq = ++searchSeqRef.current;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchingAddr(true);
    setSubmitError(null);
    try {
      const results = await forwardGeocode(q, { proximity: baseCoord, signal: controller.signal });
      if (seq !== searchSeqRef.current || controller.signal.aborted) return;
      setSearchResults(results);
      if (results.length === 0) {
        toast.info('Không tìm thấy địa chỉ phù hợp. Bạn có thể chọn trực tiếp trên bản đồ.', {
          id: 'provider-forward-geocode-empty',
        });
      }
    } catch (err) {
      if (seq !== searchSeqRef.current || controller.signal.aborted) return;
      setSubmitError(err instanceof Error ? err.message : 'Không thể tìm địa chỉ lúc này.');
    } finally {
      if (seq === searchSeqRef.current) {
        setSearchingAddr(false);
      }
    }
  };

  const handleUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSubmitError('Trình duyệt không hỗ trợ GPS. Vui lòng chọn trực tiếp trên bản đồ.');
      return;
    }
    setGpsLocating(true);
    setSubmitError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (isValidCoordinate(lat, lng)) {
          void handleMapSelect({ latitude: lat, longitude: lng }).finally(() => {
            setGpsLocating(false);
          });
        } else {
          setGpsLocating(false);
        }
      },
      () => {
        setGpsLocating(false);
        setSubmitError('Không lấy được GPS hiện tại. Hãy chọn vị trí cơ sở trên bản đồ.');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };

  const executeSave = async (values: ProviderProfileFormValues) => {
    if (!baseCoord || !isValidCoordinate(baseCoord.latitude, baseCoord.longitude)) {
      setSubmitError('Vui lòng chọn vị trí cơ sở trên bản đồ hoặc lấy GPS.');
      return;
    }
    if (!idDocUrl.trim()) {
      setDocError('Vui lòng tải lên ảnh giấy tờ tùy thân (CCCD/CMND).');
      return;
    }

    setSubmitError(null);
    const payload = {
      businessName: values.businessName.trim(),
      idDocumentUrl: idDocUrl.trim(),
      businessLicenseUrl: licenseDocUrl.trim() ? licenseDocUrl.trim() : null,
      address: values.address.trim(),
      baseLat: baseCoord.latitude,
      baseLng: baseCoord.longitude,
      serviceRadiusKm: Number(values.serviceRadiusKm),
    };

    try {
      if (isExisting) {
        await updateMutation.mutateAsync(payload);
        setConfirmUpdateOpen(false);
        toast.success('Đã cập nhật hồ sơ thợ và gửi xét duyệt lại.');
      } else {
        await registerMutation.mutateAsync(payload);
        toast.success('Đã gửi hồ sơ đăng ký thợ sửa xe thành công.');
      }
    } catch (err) {
      setConfirmUpdateOpen(false);
      setSubmitError(normalizeApiError(err).message);
    }
  };

  const blockedByActiveOrJob = Boolean(isExisting && (profile?.isActive || activeBooking));

  const onFormSubmit = (values: ProviderProfileFormValues) => {
    if (uploadingField || registerMutation.isPending || updateMutation.isPending) return;
    if (blockedByActiveOrJob) {
      setSubmitError(
        profile?.isActive
          ? 'Vui lòng tắt trạng thái nhận đơn (offline) ở Trang chủ trước khi cập nhật hồ sơ.'
          : 'Không thể cập nhật hồ sơ khi đang có đơn cứu hộ đang xử lý.',
      );
      return;
    }
    if (!idDocUrl.trim()) {
      setDocError('Vui lòng tải lên ảnh giấy tờ tùy thân (CCCD/CMND).');
      return;
    }
    if (!baseCoord || !isValidCoordinate(baseCoord.latitude, baseCoord.longitude)) {
      setSubmitError('Vui lòng chọn vị trí cơ sở trên bản đồ trước khi gửi.');
      return;
    }

    if (isExisting) {
      pendingValuesRef.current = values;
      setConfirmUpdateOpen(true);
      return;
    }

    void executeSave(values);
  };

  const isBusy = uploadingField !== null || registerMutation.isPending || updateMutation.isPending;

  if (isLoading) {
    return (
      <div className={styles.wrap}>
        <Skeleton height={24} width="35%" />
        <Card padding="lg">
          <Skeleton height={320} width="100%" />
        </Card>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={styles.wrap}>
        <Link to={accountPath} className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Quay lại tài khoản</span>
        </Link>
        <Card padding="lg">
          <ErrorState
            title="Không thể tải hồ sơ thợ"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        </Card>
      </div>
    );
  }

  const approvalMeta = profile ? APPROVAL_META[profile.approvalStatus] : null;

  return (
    <div className={styles.wrap}>
      <Link to={accountPath} className={styles.backLink}>
        <ArrowLeft size={16} />
        <span>Quay lại tài khoản</span>
      </Link>

      <div className={styles.headerRow}>
        <h2 className={styles.pageTitle}>
          {isExisting ? 'Hồ sơ thợ sửa xe' : 'Đăng ký trở thành đối tác thợ'}
        </h2>
        <p className={styles.pageSubtitle}>
          {isExisting
            ? 'Quản lý thông tin cơ sở, giấy tờ xác minh và khu vực phục vụ cứu hộ.'
            : 'Điền thông tin cơ sở, tải giấy tờ xác minh và chọn điểm đặt tiệm/khu vực hoạt động.'}
        </p>
      </div>

      <div className={styles.grid}>
        <Card padding="lg">
          <form className={styles.formCard} onSubmit={handleSubmit(onFormSubmit)} noValidate>
            {blockedByActiveOrJob && (
              <div className={`${styles.alertBox} ${styles.alertWarn}`} role="status">
                <AlertCircle size={17} />
                <span>
                  {profile?.isActive
                    ? 'Bạn đang bật nhận đơn (Online). Hãy tắt nhận đơn ở Trang chủ trước khi chỉnh sửa hồ sơ.'
                    : 'Bạn đang có đơn cứu hộ đang xử lý nên tạm thời không thể sửa hồ sơ thợ.'}
                </span>
              </div>
            )}

            {submitError && (
              <div className={`${styles.alertBox} ${styles.alertError}`} role="alert">
                <AlertCircle size={17} />
                <span>{submitError}</span>
              </div>
            )}

            {docError && (
              <div className={`${styles.alertBox} ${styles.alertError}`} role="alert">
                <AlertCircle size={17} />
                <span>{docError}</span>
              </div>
            )}

            <div className={styles.section}>
              <h3 className={styles.sectionHead}>
                <Building2 size={18} className={styles.sectionIcon} aria-hidden="true" />
                <span>Thông tin cơ sở & giấy tờ xác minh</span>
              </h3>

              <div className={styles.fieldGrid}>
                <div className={styles.fullSpan}>
                  <Input
                    label="Tên cơ sở / tên thợ"
                    placeholder="Ví dụ: Sửa xe lưu động An Phát"
                    required
                    maxLength={150}
                    disabled={isBusy}
                    error={errors.businessName?.message}
                    {...register('businessName')}
                  />
                </div>

                <div className={styles.uploadBox}>
                  <div className={styles.uploadLabelRow}>
                    <span className={styles.uploadLabel}>
                      Giấy tờ tùy thân (CCCD/CMND) <span className={styles.req}>*</span>
                    </span>
                  </div>
                  <input
                    id="provider-id-doc"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    disabled={isBusy}
                    onChange={(e) => void handleUploadDoc(e, 'id')}
                    className={styles.hiddenInput}
                  />
                  <div className={styles.uploadControls}>
                    <label htmlFor="provider-id-doc" className={styles.uploadTrigger}>
                      <Upload size={15} />
                      <span>
                        {uploadingField === 'id'
                          ? 'Đang tải...'
                          : idDocUrl
                            ? 'Thay ảnh giấy tờ'
                            : 'Tải ảnh CCCD/CMND'}
                      </span>
                    </label>
                    {idDocUrl && (
                      <span className={styles.uploadStatusOk}>
                        <FileCheck2 size={15} />
                        <span>{idDocName || 'Đã có tệp xác minh'}</span>
                      </span>
                    )}
                  </div>
                  <span className={styles.uploadHint}>
                    Định dạng JPG, JPEG, PNG hoặc WebP · Tối đa 5 MB
                  </span>
                  {idDocUrl && (
                    <button
                      type="button"
                      className={styles.docPreviewLink}
                      disabled={openingDocField === 'id'}
                      onClick={() => void handleViewDoc('id')}
                    >
                      {openingDocField === 'id' ? 'Đang mở ảnh...' : 'Xem ảnh giấy tờ đã tải'}
                    </button>
                  )}
                </div>

                <div className={styles.uploadBox}>
                  <div className={styles.uploadLabelRow}>
                    <span className={styles.uploadLabel}>Giấy phép kinh doanh (nếu có)</span>
                  </div>
                  <input
                    id="provider-license-doc"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    disabled={isBusy}
                    onChange={(e) => void handleUploadDoc(e, 'license')}
                    className={styles.hiddenInput}
                  />
                  <div className={styles.uploadControls}>
                    <label htmlFor="provider-license-doc" className={styles.uploadTrigger}>
                      <Upload size={15} />
                      <span>
                        {uploadingField === 'license'
                          ? 'Đang tải...'
                          : licenseDocUrl
                            ? 'Thay ảnh GPKD'
                            : 'Tải ảnh GPKD'}
                      </span>
                    </label>
                    {licenseDocUrl && (
                      <span className={styles.uploadStatusOk}>
                        <FileCheck2 size={15} />
                        <span>{licenseDocName || 'Đã tải giấy phép'}</span>
                      </span>
                    )}
                  </div>
                  <span className={styles.uploadHint}>
                    Tùy chọn · Ảnh JPG, PNG hoặc WebP tối đa 5 MB
                  </span>
                  {licenseDocUrl && (
                    <button
                      type="button"
                      className={styles.docPreviewLink}
                      disabled={openingDocField === 'license'}
                      onClick={() => void handleViewDoc('license')}
                    >
                      {openingDocField === 'license' ? 'Đang mở ảnh...' : 'Xem ảnh GPKD đã tải'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className={styles.section}>
              <h3 className={styles.sectionHead}>
                <MapPin size={18} className={styles.sectionIcon} aria-hidden="true" />
                <span>Địa điểm cơ sở & bán kính phục vụ</span>
              </h3>

              <div className={styles.searchRow}>
                <div className={styles.searchBox}>
                  <Search size={16} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="text"
                    className={styles.searchInput}
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Tìm địa chỉ cơ sở trên bản đồ..."
                    aria-label="Tìm địa chỉ cơ sở"
                    disabled={isBusy}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={searchingAddr}
                  disabled={isBusy}
                  onClick={() => void handleSearchAddress()}
                >
                  Tìm địa chỉ
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<LocateFixed size={15} />}
                  loading={gpsLocating}
                  disabled={isBusy}
                  onClick={handleUseCurrentGps}
                >
                  GPS
                </Button>
              </div>

              {searchResults.length > 0 && (
                <ul className={styles.resultList} role="listbox" aria-label="Gợi ý địa chỉ cơ sở">
                  {searchResults.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={false}
                        className={styles.resultBtn}
                        onClick={() => {
                          setBaseCoord({ latitude: item.latitude, longitude: item.longitude });
                          setValue('address', item.address, {
                            shouldDirty: true,
                            shouldValidate: true,
                          });
                          setSearchText(item.address);
                          setSearchResults([]);
                        }}
                      >
                        <strong>{item.placeName}</strong>
                        <small>{item.address}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className={styles.mapWrap}>
                <MotoFixMap
                  marker={baseCoord}
                  interactiveMarker
                  onSelectCoordinate={(coord) => void handleMapSelect(coord)}
                  onLocateClick={handleUseCurrentGps}
                  locating={gpsLocating}
                />
              </div>

              {baseCoord && (
                <span className={styles.coordRow}>
                  Tọa độ cơ sở: {baseCoord.latitude.toFixed(5)}, {baseCoord.longitude.toFixed(5)}
                </span>
              )}

              <div className={styles.fieldGrid}>
                <div className={styles.fullSpan}>
                  <Input
                    label="Địa chỉ cơ sở"
                    placeholder="Ví dụ: 227 Nguyễn Văn Cừ, Quận 5, TP. Hồ Chí Minh"
                    required
                    maxLength={300}
                    disabled={isBusy}
                    error={errors.address?.message}
                    {...register('address')}
                  />
                </div>

                <Input
                  label="Bán kính phục vụ (km)"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  required
                  disabled={isBusy}
                  hint="Từ 1 đến 50 km tính từ vị trí hoạt động"
                  error={errors.serviceRadiusKm?.message}
                  {...register('serviceRadiusKm')}
                />
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              fullWidth
              loading={registerMutation.isPending || updateMutation.isPending}
              disabled={isBusy || blockedByActiveOrJob}
              leftIcon={<Check size={17} />}
            >
              {isExisting ? 'Lưu và gửi duyệt lại' : 'Gửi hồ sơ đăng ký thợ'}
            </Button>
          </form>
        </Card>

        <aside className={styles.aside}>
          <Card padding="md">
            <div className={styles.asideTitle}>
              <ShieldCheck size={18} className={styles.sectionIcon} aria-hidden="true" />
              <h3>Trạng thái hồ sơ</h3>
            </div>

            {profile && approvalMeta ? (
              <>
                <div style={{ marginTop: 10 }}>
                  <Badge tone={approvalMeta.tone} dot>
                    {approvalMeta.label}
                  </Badge>
                </div>

                {profile.approvalStatus === 'PENDING' && (
                  <p className={styles.statusDesc}>
                    Hồ sơ của bạn đang chờ quản trị viên xét duyệt. Sau khi được duyệt, bạn có thể
                    chuyển sang chế độ Thợ trong mục Tài khoản.
                  </p>
                )}

                {profile.approvalStatus === 'APPROVED' && (
                  <>
                    <p className={styles.statusDesc}>
                      Hồ sơ đã được phê duyệt. Bạn có thể bật trạng thái nhận đơn tại Trang chủ Đối
                      tác Thợ khi có GPS hợp lệ.
                    </p>
                    <div className={styles.ratingRow}>
                      <Star size={16} color="#f9a825" fill="#f9a825" aria-hidden="true" />
                      <span>
                        {profile.ratingAvg != null ? profile.ratingAvg.toFixed(1) : 'Chưa có'} ·{' '}
                        {profile.ratingCount} đánh giá
                      </span>
                    </div>
                  </>
                )}

                {profile.approvalStatus === 'REJECTED' && (
                  <>
                    <p className={styles.statusDesc}>
                      Hồ sơ chưa đạt yêu cầu xét duyệt. Vui lòng chỉnh sửa theo ghi chú bên dưới và
                      gửi lại.
                    </p>
                    {profile.rejectionReason && (
                      <div className={styles.rejectionBox}>
                        <strong>Lý do từ chối: </strong>
                        {profile.rejectionReason}
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <p className={styles.statusDesc}>
                Bạn chưa gửi hồ sơ đối tác thợ. Hoàn tất biểu mẫu bên cạnh để bắt đầu xét duyệt.
              </p>
            )}
          </Card>

          <Card padding="md">
            <div className={styles.asideTitle}>
              <Clock size={18} className={styles.sectionIcon} aria-hidden="true" />
              <h3>Quy trình xét duyệt</h3>
            </div>
            <div className={styles.stepList}>
              <div className={styles.stepItem}>
                <CheckCircle2 size={15} className={styles.sectionIcon} aria-hidden="true" />
                <span>Tải ảnh giấy tờ tùy thân rõ nét và chọn vị trí cơ sở trên bản đồ.</span>
              </div>
              <div className={styles.stepItem}>
                <CheckCircle2 size={15} className={styles.sectionIcon} aria-hidden="true" />
                <span>Hồ sơ gửi mới có trạng thái Chờ duyệt (PENDING) và giữ ngoại tuyến.</span>
              </div>
              <div className={styles.stepItem}>
                <CheckCircle2 size={15} className={styles.sectionIcon} aria-hidden="true" />
                <span>
                  Khi chỉnh sửa lại hồ sơ đã nộp, trạng thái sẽ chuyển về PENDING và tự động tắt
                  nhận đơn để duyệt lại.
                </span>
              </div>
            </div>
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmUpdateOpen}
        title="Xác nhận cập nhật hồ sơ thợ"
        description="Sau khi cập nhật, hồ sơ sẽ quay về trạng thái Chờ duyệt (PENDING) và tắt nhận đơn tự động cho đến khi quản trị viên phê duyệt lại. Bạn có chắc muốn tiếp tục?"
        confirmLabel="Xác nhận cập nhật"
        cancelLabel="Hủy"
        loading={updateMutation.isPending}
        onConfirm={() => {
          if (pendingValuesRef.current) {
            void executeSave(pendingValuesRef.current);
          }
        }}
        onCancel={() => setConfirmUpdateOpen(false)}
      />
    </div>
  );
}
