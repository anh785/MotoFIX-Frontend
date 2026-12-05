import { lazy, Suspense, useEffect, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import type { ProviderProfileResponse } from '@/types/provider';
import { useAdminTabSync, usePendingProviders } from '../hooks/useAdminProviders';
import styles from './AdminPendingProvidersPage.module.css';

const ProviderReviewModal = lazy(() =>
  import('../components/ProviderReviewModal').then((m) => ({ default: m.ProviderReviewModal })),
);

const PAGE_SIZE = 10;

export function AdminPendingProvidersPage() {
  useAdminTabSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPage = Number(searchParams.get('page') ?? '0');
  const page = Number.isInteger(rawPage) && rawPage >= 0 ? rawPage : 0;

  const { data, isLoading, isFetching, isPlaceholderData, isError, error, refetch } =
    usePendingProviders(page, PAGE_SIZE);
  const [selectedProvider, setSelectedProvider] = useState<ProviderProfileResponse | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const items = data?.content ?? [];
  const totalElements = data?.totalElements ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);

  useEffect(() => {
    if (
      !isLoading &&
      !isFetching &&
      !isPlaceholderData &&
      data &&
      page > 0 &&
      data.content.length === 0
    ) {
      const nextPage = Math.max(0, Math.min(page - 1, Math.max(0, data.totalPages - 1)));
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('page', String(nextPage));
          return next;
        },
        { replace: true },
      );
    }
  }, [data, isFetching, isLoading, isPlaceholderData, page, setSearchParams]);

  const setPage = (nextPage: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', String(Math.max(0, nextPage)));
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className={styles.wrap}>
      <Card padding="lg">
        <div className={styles.toolbar}>
          <div className={styles.headingBlock}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>Danh sách hồ sơ chờ xét duyệt</h2>
              {!isLoading && !isError && (
                <Badge tone="primary">{totalElements} hồ sơ PENDING</Badge>
              )}
            </div>
            <p className={styles.subtitle}>
              Kiểm tra thông tin cơ sở, vị trí phục vụ và giấy tờ xác minh trước khi phê duyệt hoặc
              từ chối.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={15} />}
            loading={isFetching && !isLoading}
            onClick={() => {
              setReconcileNotice(null);
              void refetch();
            }}
          >
            Làm mới dữ liệu
          </Button>
        </div>

        <div style={{ marginTop: 18 }}>
          {reconcileNotice && (
            <div className={styles.noticeBanner} role="status">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{reconcileNotice}</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setReconcileNotice(null)}
              >
                Đóng
              </Button>
            </div>
          )}

          {isLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton height={52} width="100%" />
              <Skeleton height={52} width="100%" />
              <Skeleton height={52} width="100%" />
              <Skeleton height={52} width="100%" />
            </div>
          ) : isError ? (
            <ErrorState
              title="Không thể tải danh sách hồ sơ chờ xét duyệt"
              description={normalizeApiError(error).message}
              onRetry={() => void refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck size={28} />}
              title="Hiện không có hồ sơ chờ xét duyệt"
              description="Khi khách hàng đăng ký hoặc gửi duyệt lại hồ sơ thợ, hồ sơ sẽ xuất hiện tại đây."
              action={
                <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
                  Làm mới
                </Button>
              }
            />
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Cơ sở sửa xe & địa chỉ</th>
                      <th>Bán kính</th>
                      <th>Giấy tờ xác minh</th>
                      <th>Ngày tạo / Cập nhật</th>
                      <th>Trạng thái</th>
                      <th style={{ textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.bizTitle}>
                            {item.businessName || 'Chưa đặt tên cơ sở'}
                          </div>
                          <div className={styles.bizAddress}>
                            {item.address?.trim() || 'Chưa có địa chỉ văn bản'}
                          </div>
                        </td>
                        <td>{item.serviceRadiusKm != null ? `${item.serviceRadiusKm} km` : '—'}</td>
                        <td>
                          {item.businessLicenseUrl
                            ? 'Đã nộp CCCD & Giấy phép'
                            : 'Đã nộp CCCD (chưa có giấy phép)'}
                        </td>
                        <td>
                          <div className={styles.dateCell}>
                            <span>Tạo: {formatBackendDateTime(item.createdAt)}</span>
                            <span className={styles.dateMain}>
                              Cập nhật: {formatBackendDateTime(item.updatedAt || item.createdAt)}
                            </span>
                          </div>
                        </td>
                        <td>
                          <Badge tone="warning" dot>
                            PENDING
                          </Badge>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<Eye size={14} />}
                            onClick={() => {
                              setReconcileNotice(null);
                              setSelectedProvider(item);
                            }}
                          >
                            Xem chi tiết
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.mobileCards}>
                {items.map((item) => (
                  <article key={item.id} className={styles.mobileCard}>
                    <div className={styles.mobileTop}>
                      <strong className={styles.bizTitle}>
                        {item.businessName || 'Chưa đặt tên cơ sở'}
                      </strong>
                      <Badge tone="warning">PENDING</Badge>
                    </div>
                    <p className={styles.mobileMeta}>
                      {item.address?.trim() || 'Chưa có địa chỉ văn bản'}
                    </p>
                    <p className={styles.mobileMeta}>
                      Bán kính: {item.serviceRadiusKm ?? '—'} km ·{' '}
                      {item.businessLicenseUrl ? 'CCCD + Giấy phép' : 'Chỉ CCCD'}
                    </p>
                    <p className={styles.mobileMeta}>
                      Tạo: {formatBackendDateTime(item.createdAt)} · Cập nhật:{' '}
                      {formatBackendDateTime(item.updatedAt || item.createdAt)}
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      fullWidth
                      leftIcon={<Eye size={14} />}
                      onClick={() => {
                        setReconcileNotice(null);
                        setSelectedProvider(item);
                      }}
                    >
                      Xem chi tiết
                    </Button>
                  </article>
                ))}
              </div>

              <div className={styles.paginationRow}>
                <span className={styles.pageInfo}>
                  Trang {page + 1} / {totalPages} ({totalElements} hồ sơ)
                </span>
                <div className={styles.pageButtons}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<ChevronLeft size={15} />}
                    disabled={page <= 0 || isFetching}
                    onClick={() => setPage(page - 1)}
                  >
                    Trang trước
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    rightIcon={<ChevronRight size={15} />}
                    disabled={page >= totalPages - 1 || isFetching}
                    onClick={() => setPage(page + 1)}
                  >
                    Trang sau
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </Card>

      {selectedProvider && (
        <Suspense fallback={null}>
          <ProviderReviewModal
            provider={selectedProvider}
            open={Boolean(selectedProvider)}
            onClose={() => setSelectedProvider(null)}
            onRefreshPending={() => refetch()}
            onReconcileNotice={(msg) => setReconcileNotice(msg)}
          />
        </Suspense>
      )}
    </div>
  );
}
