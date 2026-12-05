import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  FileWarning,
  ImageOff,
  ShieldCheck,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { Badge, Button, ConfirmDialog, Modal } from '@/components/ui';
import {
  formatBackendDateTime,
  formatShortBookingCode,
} from '@/features/bookings/utils/phase08Utils';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { isValidCoordinate } from '@/services/mapboxGeocoding';
import type { ProviderProfileResponse } from '@/types/provider';
import { getAdminProviderDocumentSignedUrlApi } from '../api/adminApi';
import { useApproveProviderMutation, useRejectProviderMutation } from '../hooks/useAdminProviders';
import {
  REJECT_REASON_MAX_LENGTH,
  rejectProviderSchema,
  type RejectProviderFormValues,
} from '../schemas/rejectProviderSchema';
import styles from './ProviderReviewModal.module.css';

export interface ProviderReviewModalProps {
  provider: ProviderProfileResponse | null;
  open: boolean;
  onClose: () => void;
  onRefreshPending: () => Promise<unknown> | void;
  onActionCompleted?: () => void;
  onReconcileNotice?: (message: string) => void;
}

export function ProviderReviewModal({
  provider,
  open,
  onClose,
  onRefreshPending,
  onActionCompleted,
  onReconcileNotice,
}: ProviderReviewModalProps) {
  const approveMutation = useApproveProviderMutation();
  const rejectMutation = useRejectProviderMutation();
  const actionLockRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const refreshAttemptedRef = useRef<{ id?: boolean; license?: boolean }>({});
  const docAbortRef = useRef<AbortController | null>(null);

  useDialogA11y(open && Boolean(provider), dialogRef);

  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [zoomedDoc, setZoomedDoc] = useState<{
    kind: 'id' | 'license';
    rawPath: string;
    title: string;
    url: string;
  } | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});
  const [signedUrls, setSignedUrls] = useState<{
    idDocumentUrl?: string;
    businessLicenseUrl?: string;
  }>({});
  const [loadingDocs, setLoadingDocs] = useState<{ id?: boolean; license?: boolean }>({});

  const {
    register,
    handleSubmit,
    watch,
    reset: resetRejectForm,
    formState: { errors: rejectErrors },
  } = useForm<RejectProviderFormValues>({
    resolver: zodResolver(rejectProviderSchema),
    defaultValues: { reason: '' },
  });

  const reasonText = watch('reason') ?? '';

  useEffect(() => {
    if (!open) {
      docAbortRef.current?.abort();
      refreshAttemptedRef.current = {};
      setConfirmApproveOpen(false);
      setRejectModalOpen(false);
      setActionError(null);
      setZoomedDoc(null);
      setSignedUrls({});
      setLoadingDocs({});
      setBrokenUrls({});
      resetRejectForm({ reason: '' });
      return;
    }
    refreshAttemptedRef.current = {};
    setActionError(null);
    setConfirmApproveOpen(false);
    setRejectModalOpen(false);
    setZoomedDoc(null);
    setSignedUrls({});
    setBrokenUrls({});
    resetRejectForm({ reason: '' });
  }, [open, provider?.id, resetRejectForm]);

  const fetchSignedDoc = async (
    providerId: string,
    kind: 'id' | 'license',
    rawPath: string | null | undefined,
    signal: AbortSignal,
  ) => {
    if (!rawPath || !rawPath.startsWith('provider-documents/')) return;
    setLoadingDocs((prev) => ({ ...prev, [kind]: true }));
    setBrokenUrls((prev) => {
      if (!prev[rawPath]) return prev;
      const next = { ...prev };
      delete next[rawPath];
      return next;
    });
    try {
      const res = await getAdminProviderDocumentSignedUrlApi(
        providerId,
        kind === 'id' ? 'id-document' : 'business-license',
        signal,
      );
      if (!signal.aborted && res?.url) {
        setSignedUrls((prev) => ({
          ...prev,
          [kind === 'id' ? 'idDocumentUrl' : 'businessLicenseUrl']: res.url,
        }));
      } else if (!signal.aborted) {
        setBrokenUrls((prev) => ({ ...prev, [rawPath]: true }));
      }
    } catch {
      if (!signal.aborted) {
        setBrokenUrls((prev) => ({ ...prev, [rawPath]: true }));
      }
    } finally {
      if (!signal.aborted) {
        setLoadingDocs((prev) => ({ ...prev, [kind]: false }));
      }
    }
  };

  useEffect(() => {
    if (!open || !provider) return;
    docAbortRef.current?.abort();
    const controller = new AbortController();
    docAbortRef.current = controller;

    void fetchSignedDoc(provider.id, 'id', provider.idDocumentUrl?.trim(), controller.signal);
    void fetchSignedDoc(
      provider.id,
      'license',
      provider.businessLicenseUrl?.trim(),
      controller.signal,
    );

    return () => controller.abort();
  }, [open, provider]);

  useEffect(() => {
    if (!open || confirmApproveOpen || rejectModalOpen || Boolean(zoomedDoc)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !actionLockRef.current) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmApproveOpen, rejectModalOpen, zoomedDoc, onClose]);

  if (!open || !provider) return null;

  const isBusy = actionLockRef.current || approveMutation.isPending || rejectMutation.isPending;
  const canModerate = provider.approvalStatus === 'PENDING';
  const hasValidCoords =
    provider.baseLat != null &&
    provider.baseLng != null &&
    isValidCoordinate(provider.baseLat, provider.baseLng);

  const markBroken = (url: string) => {
    setBrokenUrls((prev) => ({ ...prev, [url]: true }));
  };

  const handleDocImageError = async (kind: 'id' | 'license', rawPath: string) => {
    if (!rawPath.startsWith('provider-documents/') || refreshAttemptedRef.current[kind]) {
      markBroken(rawPath);
      return;
    }
    refreshAttemptedRef.current[kind] = true;
    const controller = docAbortRef.current ?? new AbortController();
    docAbortRef.current = controller;
    await fetchSignedDoc(provider.id, kind, rawPath, controller.signal);
  };

  const handleRetryDoc = async (kind: 'id' | 'license', rawPath: string) => {
    refreshAttemptedRef.current[kind] = true;
    docAbortRef.current?.abort();
    const controller = new AbortController();
    docAbortRef.current = controller;
    await fetchSignedDoc(provider.id, kind, rawPath, controller.signal);
  };

  const handleActionFailure = async (err: unknown) => {
    const apiErr = normalizeApiError(err);
    setConfirmApproveOpen(false);
    setRejectModalOpen(false);
    await Promise.resolve(onRefreshPending());

    if (apiErr.isTimeout || apiErr.status === 0) {
      const msg =
        'Yêu cầu quá thời gian chờ hoặc mất kết nối. Hệ thống đã làm mới danh sách chờ duyệt để bạn đối chiếu lại trạng thái thực tế trước khi thao tác tiếp.';
      setActionError(msg);
      onReconcileNotice?.(msg);
      toast.error(msg, { id: 'admin-review-action-timeout' });
      return;
    }

    setActionError(apiErr.message);
    onReconcileNotice?.(apiErr.message);
    toast.error(apiErr.message, { id: `admin-review-action-err-${apiErr.status}` });
  };

  const handleConfirmApprove = async () => {
    if (!canModerate || actionLockRef.current || approveMutation.isPending) return;
    actionLockRef.current = true;
    setActionError(null);
    try {
      await approveMutation.mutateAsync(provider.id);
      setConfirmApproveOpen(false);
      toast.success(`Đã phê duyệt hồ sơ "${provider.businessName || 'Cơ sở sửa xe'}".`);
      onActionCompleted?.();
      onClose();
    } catch (err) {
      await handleActionFailure(err);
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleRejectSubmit = async (values: RejectProviderFormValues) => {
    if (!canModerate || actionLockRef.current || rejectMutation.isPending) return;
    actionLockRef.current = true;
    setActionError(null);
    try {
      await rejectMutation.mutateAsync({
        providerId: provider.id,
        reason: values.reason.trim(),
      });
      setRejectModalOpen(false);
      resetRejectForm({ reason: '' });
      toast.success(`Đã từ chối hồ sơ "${provider.businessName || 'Cơ sở sửa xe'}".`);
      onActionCompleted?.();
      onClose();
    } catch (err) {
      await handleActionFailure(err);
    } finally {
      actionLockRef.current = false;
    }
  };

  const rawIdDocPath = provider.idDocumentUrl?.trim() ?? '';
  const rawLicenseDocPath = provider.businessLicenseUrl?.trim() ?? '';
  const isIdDocPrivate = rawIdDocPath.startsWith('provider-documents/');
  const isLicenseDocPrivate = rawLicenseDocPath.startsWith('provider-documents/');
  const resolvedIdDocUrl = isIdDocPrivate ? signedUrls.idDocumentUrl : null;
  const resolvedLicenseDocUrl = isLicenseDocPrivate ? signedUrls.businessLicenseUrl : null;

  return (
    <>
      <div
        className={styles.overlay}
        onClick={(event) => {
          if (event.target === event.currentTarget && !isBusy) {
            onClose();
          }
        }}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          className={styles.dialog}
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết hồ sơ xét duyệt"
        >
          <div className={styles.header}>
            <div className={styles.headerMeta}>
              <div className={styles.headerTop}>
                <Badge tone="warning" dot>
                  {provider.approvalStatus === 'PENDING'
                    ? 'Đang chờ duyệt'
                    : provider.approvalStatus === 'APPROVED'
                      ? 'Đã phê duyệt'
                      : 'Bị từ chối'}
                </Badge>
                <span className={styles.subtitle}>
                  Mã hồ sơ {formatShortBookingCode(provider.id)}
                </span>
              </div>
              <h2 className={styles.title}>
                {provider.businessName || 'Cơ sở sửa xe chưa đặt tên'}
              </h2>
              <p className={styles.subtitle}>
                Tạo lúc {formatBackendDateTime(provider.createdAt)} · Cập nhật{' '}
                {formatBackendDateTime(provider.updatedAt)}
              </p>
            </div>

            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Đóng chi tiết hồ sơ"
              onClick={() => {
                if (!isBusy) onClose();
              }}
            >
              <X size={18} />
            </button>
          </div>

          <div className={styles.body}>
            {actionError && (
              <div className={`${styles.alertBox} ${styles.alertError}`} role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{actionError}</span>
              </div>
            )}

            {provider.rejectionReason && (
              <div className={`${styles.alertBox} ${styles.alertWarn}`}>
                <FileWarning size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  Lý do từ chối trước đó: <strong>{provider.rejectionReason}</strong>
                </span>
              </div>
            )}

            <div className={styles.grid}>
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>
                  <Building2 size={18} className={styles.sectionIcon} aria-hidden="true" />
                  <span>Thông tin cơ sở & phạm vi hoạt động</span>
                </h3>

                <div className={styles.infoList}>
                  <div className={`${styles.infoItem} ${styles.infoItemFull}`}>
                    <span className={styles.infoLabel}>Địa chỉ cơ sở</span>
                    <span className={styles.infoValue}>
                      {provider.address?.trim() || 'Chưa cung cấp địa chỉ văn bản'}
                    </span>
                  </div>

                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>Tọa độ cơ sở</span>
                    <span className={styles.infoValue}>
                      {hasValidCoords
                        ? `${provider.baseLat?.toFixed(5)}, ${provider.baseLng?.toFixed(5)}`
                        : 'Chưa có tọa độ hợp lệ'}
                    </span>
                  </div>

                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>Bán kính phục vụ</span>
                    <span className={styles.infoValue}>
                      {provider.serviceRadiusKm != null ? `${provider.serviceRadiusKm} km` : '—'}
                    </span>
                  </div>

                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>Trạng thái trực tuyến</span>
                    <span className={styles.infoValue}>
                      {provider.isActive ? 'Đang bật nhận đơn' : 'Ngoại tuyến'}
                    </span>
                  </div>

                  <div className={styles.infoItem}>
                    <span className={styles.infoLabel}>Đánh giá</span>
                    <span className={styles.infoValue}>
                      {provider.ratingAvg != null
                        ? `${provider.ratingAvg.toFixed(1)} (${provider.ratingCount} lượt)`
                        : `Chưa có (${provider.ratingCount} lượt)`}
                    </span>
                  </div>
                </div>

                {hasValidCoords && provider.baseLat != null && provider.baseLng != null ? (
                  <div className={styles.mapBox}>
                    <MotoFixMap
                      marker={{ latitude: provider.baseLat, longitude: provider.baseLng }}
                      interactiveMarker={false}
                      radiusKm={provider.serviceRadiusKm ?? 5}
                    />
                  </div>
                ) : (
                  <div className={styles.mapEmpty}>Không có tọa độ hợp lệ để hiển thị bản đồ.</div>
                )}
              </section>

              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>
                  <ShieldCheck size={18} className={styles.sectionIcon} aria-hidden="true" />
                  <span>Giấy tờ xác minh</span>
                </h3>

                <div className={styles.docList}>
                  <div className={styles.docCard}>
                    <div className={styles.docHead}>
                      <span className={styles.docLabel}>Ảnh CCCD / CMND (Bắt buộc)</span>
                      {resolvedIdDocUrl &&
                        !brokenUrls[rawIdDocPath] &&
                        !brokenUrls[resolvedIdDocUrl] && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<ZoomIn size={14} />}
                            onClick={() =>
                              setZoomedDoc({
                                kind: 'id',
                                rawPath: rawIdDocPath,
                                title: 'Ảnh CCCD / CMND',
                                url: resolvedIdDocUrl,
                              })
                            }
                          >
                            Phóng to ảnh
                          </Button>
                        )}
                    </div>

                    <div className={styles.docImgFrame}>
                      {!rawIdDocPath ? (
                        <div className={styles.docMissing}>
                          <ImageOff size={22} />
                          <span>Không có ảnh CCCD/CMND.</span>
                        </div>
                      ) : !isIdDocPrivate ? (
                        <div className={styles.docMissing}>
                          <FileWarning size={22} />
                          <span>
                            Đường dẫn giấy tờ thuộc dữ liệu cũ chưa được xác minh qua kho bảo mật —
                            không tự động tải.
                          </span>
                        </div>
                      ) : loadingDocs.id ? (
                        <div className={styles.docMissing}>
                          <span>Đang tải ảnh bảo mật...</span>
                        </div>
                      ) : !resolvedIdDocUrl ||
                        brokenUrls[rawIdDocPath] ||
                        brokenUrls[resolvedIdDocUrl] ? (
                        <div className={styles.docMissing}>
                          <ImageOff size={22} />
                          <span>Không thể tải ảnh CCCD/CMND. Kiểm tra đường dẫn tệp.</span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleRetryDoc('id', rawIdDocPath)}
                          >
                            Tải lại ảnh bảo mật
                          </Button>
                        </div>
                      ) : (
                        <img
                          src={resolvedIdDocUrl}
                          alt={`CCCD/CMND của ${provider.businessName || 'thợ'}`}
                          loading="lazy"
                          className={styles.docImg}
                          onError={() => void handleDocImageError('id', rawIdDocPath)}
                          onClick={() =>
                            setZoomedDoc({
                              kind: 'id',
                              rawPath: rawIdDocPath,
                              title: 'Ảnh CCCD / CMND',
                              url: resolvedIdDocUrl,
                            })
                          }
                        />
                      )}
                    </div>
                  </div>

                  <div className={styles.docCard}>
                    <div className={styles.docHead}>
                      <span className={styles.docLabel}>Giấy phép kinh doanh (Tùy chọn)</span>
                      {resolvedLicenseDocUrl &&
                        !brokenUrls[rawLicenseDocPath] &&
                        !brokenUrls[resolvedLicenseDocUrl] && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<ZoomIn size={14} />}
                            onClick={() =>
                              setZoomedDoc({
                                kind: 'license',
                                rawPath: rawLicenseDocPath,
                                title: 'Giấy phép kinh doanh',
                                url: resolvedLicenseDocUrl,
                              })
                            }
                          >
                            Phóng to ảnh
                          </Button>
                        )}
                    </div>

                    <div className={styles.docImgFrame}>
                      {!rawLicenseDocPath ? (
                        <div className={styles.docMissing}>
                          <FileWarning size={20} />
                          <span>Thợ không cung cấp giấy phép kinh doanh.</span>
                        </div>
                      ) : !isLicenseDocPrivate ? (
                        <div className={styles.docMissing}>
                          <FileWarning size={20} />
                          <span>
                            Đường dẫn giấy phép thuộc dữ liệu cũ chưa được xác minh qua kho bảo mật
                            — không tự động tải.
                          </span>
                        </div>
                      ) : loadingDocs.license ? (
                        <div className={styles.docMissing}>
                          <span>Đang tải ảnh bảo mật...</span>
                        </div>
                      ) : !resolvedLicenseDocUrl ||
                        brokenUrls[rawLicenseDocPath] ||
                        brokenUrls[resolvedLicenseDocUrl] ? (
                        <div className={styles.docMissing}>
                          <ImageOff size={22} />
                          <span>Không thể tải ảnh giấy phép kinh doanh.</span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleRetryDoc('license', rawLicenseDocPath)}
                          >
                            Tải lại ảnh bảo mật
                          </Button>
                        </div>
                      ) : (
                        <img
                          src={resolvedLicenseDocUrl}
                          alt={`Giấy phép kinh doanh của ${provider.businessName || 'thợ'}`}
                          loading="lazy"
                          className={styles.docImg}
                          onError={() => void handleDocImageError('license', rawLicenseDocPath)}
                          onClick={() =>
                            setZoomedDoc({
                              kind: 'license',
                              rawPath: rawLicenseDocPath,
                              title: 'Giấy phép kinh doanh',
                              url: resolvedLicenseDocUrl,
                            })
                          }
                        />
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <div className={styles.footer}>
            <Button type="button" variant="secondary" disabled={isBusy} onClick={onClose}>
              Đóng
            </Button>
            {canModerate && (
              <>
                <Button
                  type="button"
                  variant="danger"
                  leftIcon={<XCircle size={16} />}
                  disabled={isBusy}
                  onClick={() => {
                    setActionError(null);
                    setRejectModalOpen(true);
                  }}
                >
                  Từ chối hồ sơ
                </Button>
                <Button
                  type="button"
                  leftIcon={<CheckCircle2 size={16} />}
                  disabled={isBusy}
                  onClick={() => {
                    setActionError(null);
                    setConfirmApproveOpen(true);
                  }}
                >
                  Phê duyệt hồ sơ
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmApproveOpen}
        title="Xác nhận phê duyệt hồ sơ"
        description={`Bạn sắp phê duyệt hồ sơ "${provider.businessName || 'Cơ sở sửa xe'}". Sau khi duyệt, hồ sơ chuyển sang trạng thái ĐÃ DUYỆT (APPROVED), xóa lý do từ chối cũ và tài khoản được cấp quyền Thợ sửa xe (vẫn giữ quyền Khách hàng và ở trạng thái ngoại tuyến cho đến khi thợ tự bật nhận đơn).`}
        confirmLabel="Xác nhận phê duyệt"
        cancelLabel="Hủy"
        loading={approveMutation.isPending}
        onConfirm={() => void handleConfirmApprove()}
        onCancel={() => {
          if (!approveMutation.isPending) setConfirmApproveOpen(false);
        }}
      />

      <Modal
        open={rejectModalOpen}
        onClose={() => {
          if (!rejectMutation.isPending) setRejectModalOpen(false);
        }}
        title="Từ chối hồ sơ thợ sửa xe"
        closeDisabled={rejectMutation.isPending}
      >
        <form className={styles.rejectForm} onSubmit={handleSubmit(handleRejectSubmit)} noValidate>
          <p className={styles.rejectDesc}>
            Nhập lý do cụ thể để khách hàng biết cần chỉnh sửa thông tin hoặc giấy tờ nào trước khi
            gửi duyệt lại.
          </p>

          <div>
            <label htmlFor="reject-provider-reason" className={styles.textareaLabel}>
              Lý do từ chối *
            </label>
            <textarea
              id="reject-provider-reason"
              className={`${styles.textarea} ${rejectErrors.reason ? styles.textareaError : ''}`}
              placeholder="Ví dụ: Ảnh CCCD bị mờ hoặc thiếu thông tin địa chỉ cơ sở..."
              aria-invalid={Boolean(rejectErrors.reason)}
              aria-describedby={
                rejectErrors.reason?.message ? 'reject-provider-reason-err' : undefined
              }
              disabled={rejectMutation.isPending}
              {...register('reason')}
            />
            <div className={styles.counterRow}>
              {rejectErrors.reason?.message ? (
                <span id="reject-provider-reason-err" className={styles.fieldError} role="alert">
                  {rejectErrors.reason.message}
                </span>
              ) : (
                <span />
              )}
              <span
                className={`${styles.counterText} ${
                  reasonText.trim().length > REJECT_REASON_MAX_LENGTH ? styles.counterOver : ''
                }`}
              >
                {reasonText.trim().length}/{REJECT_REASON_MAX_LENGTH} ký tự
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <Button
              type="button"
              variant="secondary"
              disabled={rejectMutation.isPending}
              onClick={() => setRejectModalOpen(false)}
            >
              Hủy
            </Button>
            <Button type="submit" variant="danger" loading={rejectMutation.isPending}>
              Xác nhận từ chối
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(zoomedDoc)}
        onClose={() => setZoomedDoc(null)}
        title={zoomedDoc?.title ?? ''}
      >
        {zoomedDoc && (
          <div className={styles.lightboxWrap}>
            <img
              src={zoomedDoc.url}
              alt={zoomedDoc.title}
              className={styles.lightboxImg}
              onError={() => {
                void handleDocImageError(zoomedDoc.kind, zoomedDoc.rawPath);
                setZoomedDoc(null);
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" onClick={() => setZoomedDoc(null)}>
                Đóng ảnh
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
