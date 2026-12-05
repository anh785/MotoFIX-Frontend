import { lazy, Suspense, useState } from 'react';
import { AlertCircle, ArrowRight, Clock, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import { useAuthStore } from '@/stores/authStore';
import type { ProviderProfileResponse } from '@/types/provider';
import { useAdminTabSync, usePendingProviders } from '../hooks/useAdminProviders';
import styles from './AdminDashboardPage.module.css';

const ProviderReviewModal = lazy(() =>
  import('../components/ProviderReviewModal').then((m) => ({ default: m.ProviderReviewModal })),
);

export function AdminDashboardPage() {
  useAdminTabSync();
  const navigate = useNavigate();
  const sessionUser = useAuthStore((state) => state.user);
  const { data: userProfile } = useCurrentUserProfile();

  const { data, isLoading, isFetching, isError, error, refetch } = usePendingProviders(0, 5);
  const [selectedProvider, setSelectedProvider] = useState<ProviderProfileResponse | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const adminName = userProfile?.fullName || sessionUser?.fullName || 'Quản trị viên MotoFix';
  const adminEmail = userProfile?.email || sessionUser?.email || '';
  const pendingItems = data?.content ?? [];
  const totalPending = data?.totalElements ?? 0;

  return (
    <div className={styles.wrap}>
      <div className={styles.topGrid}>
        <Card padding="lg" className={styles.adminCard}>
          <div className={styles.adminIdentity}>
            <Avatar name={adminName} src={userProfile?.avatarUrl} size="lg" />
            <div className={styles.adminMeta}>
              <div className={styles.adminNameRow}>
                <h2 className={styles.adminName}>{adminName}</h2>
                <Badge tone="primary" dot>
                  Quản trị viên
                </Badge>
              </div>
              <p className={styles.adminSub}>{adminEmail}</p>
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => navigate('/admin/account')}
          >
            Quản lý tài khoản
          </Button>
        </Card>

        <Card padding="lg" className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Hồ sơ thợ chờ xét duyệt</span>
          <div className={styles.kpiValueRow}>
            {isLoading ? (
              <Skeleton height={36} width={72} />
            ) : (
              <strong className={styles.kpiCount} data-testid="admin-pending-count">
                {totalPending}
              </strong>
            )}
            <span className={styles.kpiIconBox} aria-hidden="true">
              <Clock size={20} />
            </span>
          </div>
          <p className={styles.kpiHint}>Tổng số hồ sơ đang ở trạng thái PENDING từ hệ thống</p>
        </Card>
      </div>

      <Card padding="lg">
        <div className={styles.sectionHeader}>
          <div>
            <h3 className={styles.sectionTitle}>Hồ sơ thợ chờ duyệt gần đây</h3>
            <p className={styles.sectionDesc}>
              Hiển thị tối đa 5 hồ sơ đang chờ xét duyệt. Nhấn Xem chi tiết để kiểm tra giấy tờ.
            </p>
          </div>

          <div className={styles.headerActions}>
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
              Làm mới
            </Button>
            <Button
              type="button"
              size="sm"
              rightIcon={<ArrowRight size={15} />}
              onClick={() => navigate('/admin/providers')}
            >
              Đến trang xét duyệt
            </Button>
          </div>
        </div>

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
            <Skeleton height={48} width="100%" />
            <Skeleton height={48} width="100%" />
            <Skeleton height={48} width="100%" />
          </div>
        ) : isError ? (
          <ErrorState
            title="Không thể tải danh sách hồ sơ chờ duyệt"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : pendingItems.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck size={28} />}
            title="Không có hồ sơ nào đang chờ xét duyệt"
            description="Tất cả hồ sơ đối tác thợ sửa xe hiện đã được xử lý."
            action={
              <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
                Kiểm tra lại
              </Button>
            }
          />
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Cơ sở sửa xe</th>
                    <th>Bán kính</th>
                    <th>Giấy tờ</th>
                    <th>Cập nhật</th>
                    <th>Trạng thái</th>
                    <th style={{ textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className={styles.cellTitle}>
                          {item.businessName || 'Chưa đặt tên cơ sở'}
                        </div>
                        <div className={styles.cellSub}>
                          {item.address?.trim() || 'Chưa có địa chỉ văn bản'}
                        </div>
                      </td>
                      <td>{item.serviceRadiusKm != null ? `${item.serviceRadiusKm} km` : '—'}</td>
                      <td>{item.businessLicenseUrl ? 'CCCD + Giấy phép' : 'Chỉ CCCD'}</td>
                      <td>{formatBackendDateTime(item.updatedAt || item.createdAt)}</td>
                      <td>
                        <Badge tone="warning" dot>
                          Chờ duyệt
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
              {pendingItems.map((item) => (
                <div key={item.id} className={styles.mobileCard}>
                  <div className={styles.mobileTop}>
                    <strong className={styles.cellTitle}>
                      {item.businessName || 'Chưa đặt tên cơ sở'}
                    </strong>
                    <Badge tone="warning">Chờ duyệt</Badge>
                  </div>
                  <p className={styles.mobileMeta}>
                    {item.address?.trim() || 'Chưa có địa chỉ văn bản'}
                  </p>
                  <p className={styles.mobileMeta}>
                    Bán kính: {item.serviceRadiusKm ?? '—'} km · Cập nhật:{' '}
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
                </div>
              ))}
            </div>
          </>
        )}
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
