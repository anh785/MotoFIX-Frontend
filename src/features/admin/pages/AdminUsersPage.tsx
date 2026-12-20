import { useEffect, useState } from 'react';
import { Eye, Lock, RefreshCw, Search, Unlock, Users } from 'lucide-react';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/components/ui';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import {
  useAdminUserDetail,
  useAdminUsers,
  useUpdateAdminUserStatusMutation,
} from '../hooks/useAdminManagement';
import styles from './AdminManagement.module.css';

const PAGE_SIZE = 10;

const ROLE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả vai trò' },
  { value: 'CUSTOMER', label: 'Khách hàng' },
  { value: 'PROVIDER', label: 'Thợ cứu hộ' },
];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'locked', label: 'Đã khóa' },
];

export function AdminUsersPage() {
  const [searchInput, setSearchInput] = useState('');
  const [appliedQ, setAppliedQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    id: string;
    name: string;
    nextStatus: 'active' | 'locked';
  } | null>(null);

  const listQuery = useAdminUsers({
    q: appliedQ,
    role: roleFilter,
    status: statusFilter,
    page,
    size: PAGE_SIZE,
  });
  const detailQuery = useAdminUserDetail(selectedId);
  const statusMutation = useUpdateAdminUserStatusMutation();

  const items = listQuery.data?.content ?? [];
  const totalPages = Math.max(1, listQuery.data?.totalPages ?? 1);
  const totalElements = listQuery.data?.totalElements ?? 0;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setAppliedQ((prev) => {
        if (prev === next) return prev;
        setPage(0);
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!listQuery.isPlaceholderData && listQuery.data && page >= totalPages) {
      setPage(Math.max(0, totalPages - 1));
    }
  }, [listQuery.isPlaceholderData, listQuery.data, page, totalPages]);

  const handleApplyFilter = () => {
    setPage(0);
    setAppliedQ(searchInput.trim());
  };

  const handleConfirmStatus = async () => {
    if (!confirmTarget) return;
    try {
      await statusMutation.mutateAsync({
        userId: confirmTarget.id,
        status: confirmTarget.nextStatus,
      });
      toast.success(
        confirmTarget.nextStatus === 'locked'
          ? `Đã khóa tài khoản ${confirmTarget.name}.`
          : `Đã mở khóa tài khoản ${confirmTarget.name}.`,
      );
      setConfirmTarget(null);
    } catch (err) {
      toast.error(normalizeApiError(err).message);
      setConfirmTarget(null);
    }
  };

  return (
    <div className={styles.wrap}>
      <Card padding="lg">
        <div className={styles.filterRow}>
          <Input
            label="Tìm kiếm người dùng"
            placeholder="Tên, email hoặc số điện thoại..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleApplyFilter();
            }}
            leftIcon={<Search size={15} />}
          />
          <Select
            label="Vai trò"
            options={ROLE_OPTIONS}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(0);
            }}
          />
          <Select
            label="Trạng thái"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="button" size="sm" onClick={handleApplyFilter}>
              Lọc
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw size={14} />}
              loading={listQuery.isFetching && !listQuery.isLoading}
              onClick={() => void listQuery.refetch()}
            >
              Làm mới
            </Button>
          </div>
        </div>
      </Card>

      <Card padding="lg">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <strong>Danh sách người dùng (Khách hàng & Thợ)</strong>
          <Badge tone="primary">{totalElements} tài khoản</Badge>
        </div>

        {listQuery.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton height={44} width="100%" />
            <Skeleton height={44} width="100%" />
            <Skeleton height={44} width="100%" />
          </div>
        ) : listQuery.isError ? (
          <ErrorState
            title="Không thể tải danh sách người dùng"
            description={normalizeApiError(listQuery.error).message}
            onRetry={() => void listQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Users size={28} />}
            title="Không tìm thấy người dùng phù hợp"
            description="Thử thay đổi từ khóa hoặc bộ lọc vai trò/trạng thái."
          />
        ) : (
          <>
            <div
              className={styles.tableWrap}
              style={{ opacity: listQuery.isPlaceholderData ? 0.55 : 1, transition: 'opacity 150ms' }}
            >
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Người dùng</th>
                    <th>Liên hệ</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    <th>Ngày tạo</th>
                    <th style={{ textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const isLocked = item.status?.toLowerCase() === 'locked';
                    return (
                      <tr key={item.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <Avatar name={item.fullName} src={item.avatarUrl} size="sm" />
                            <div>
                              <div className={styles.cellTitle}>{item.fullName}</div>
                              <div className={styles.cellSub}>{item.authProvider || 'LOCAL'}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div>{item.email}</div>
                          <div className={styles.cellSub}>{item.phone}</div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {item.roles.map((r) => (
                              <Badge key={r} tone={r === 'PROVIDER' ? 'info' : 'neutral'}>
                                {r}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td>
                          <Badge tone={isLocked ? 'danger' : 'success'} dot>
                            {isLocked ? 'Đã khóa' : 'Hoạt động'}
                          </Badge>
                        </td>
                        <td>{formatBackendDateTime(item.createdAt)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              leftIcon={<Eye size={14} />}
                              onClick={() => setSelectedId(item.id)}
                            >
                              Chi tiết
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={isLocked ? 'secondary' : 'danger'}
                              leftIcon={isLocked ? <Unlock size={14} /> : <Lock size={14} />}
                              onClick={() =>
                                setConfirmTarget({
                                  id: item.id,
                                  name: item.fullName,
                                  nextStatus: isLocked ? 'active' : 'locked',
                                })
                              }
                            >
                              {isLocked ? 'Mở khóa' : 'Khóa'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className={styles.mobileCards}>
              {items.map((item) => {
                const isLocked = item.status?.toLowerCase() === 'locked';
                return (
                  <div key={item.id} className={styles.mobileCard}>
                    <div className={styles.mobileTop}>
                      <strong>{item.fullName}</strong>
                      <Badge tone={isLocked ? 'danger' : 'success'}>
                        {isLocked ? 'Đã khóa' : 'Hoạt động'}
                      </Badge>
                    </div>
                    <div className={styles.cellSub}>
                      {item.email} · {item.phone}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedId(item.id)}
                      >
                        Chi tiết
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isLocked ? 'secondary' : 'danger'}
                        onClick={() =>
                          setConfirmTarget({
                            id: item.id,
                            name: item.fullName,
                            nextStatus: isLocked ? 'active' : 'locked',
                          })
                        }
                      >
                        {isLocked ? 'Mở khóa' : 'Khóa'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={styles.paginationRow}>
              <span>
                Trang {page + 1} / {totalPages} ({totalElements} tài khoản)
                {listQuery.isPlaceholderData ? ' · Đang tải trang...' : ''}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page <= 0 || listQuery.isPlaceholderData}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Trước
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={page + 1 >= totalPages || listQuery.isPlaceholderData}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title="Hồ sơ người dùng"
        eyebrow="Chỉ xem & khóa/mở khóa"
        wide
      >
        {detailQuery.isLoading ? (
          <Skeleton height={100} width="100%" />
        ) : detailQuery.isError ? (
          <ErrorState
            title="Không thể tải hồ sơ người dùng"
            description={normalizeApiError(detailQuery.error).message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailQuery.data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className={styles.detailGrid}>
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Thông tin cơ bản</span>
                <strong>{detailQuery.data.fullName}</strong>
                <span>{detailQuery.data.email}</span>
                <span>{detailQuery.data.phone}</span>
                <span>Trạng thái: {detailQuery.data.status}</span>
                <span>Đăng nhập: {detailQuery.data.authProvider || 'LOCAL'}</span>
              </div>
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Hoạt động cứu hộ</span>
                <span>Tổng đơn (Khách): {detailQuery.data.customerTotalBookings}</span>
                <span>Hoàn thành: {detailQuery.data.customerCompletedBookings}</span>
                <span>Đã hủy: {detailQuery.data.customerCancelledBookings}</span>
                <span>Đơn đang xử lý: {detailQuery.data.activeBookingsCount}</span>
              </div>
            </div>

            {detailQuery.data.providerProfile && (
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Hồ sơ thợ cứu hộ</span>
                <strong>{detailQuery.data.providerProfile.businessName || 'Chưa đặt tên'}</strong>
                <span>Trạng thái duyệt: {detailQuery.data.providerProfile.approvalStatus}</span>
                <span>
                  Online: {detailQuery.data.providerProfile.isActive ? 'Đang bật' : 'Đang tắt'}
                </span>
                <span>
                  Tổng đơn đã nhận: {detailQuery.data.providerProfile.providerTotalBookings} (Hoàn
                  thành: {detailQuery.data.providerProfile.providerCompletedBookings})
                </span>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.nextStatus === 'locked' ? 'Khóa tài khoản người dùng?' : 'Mở khóa tài khoản?'
        }
        description={
          confirmTarget?.nextStatus === 'locked'
            ? `Tài khoản ${confirmTarget.name} sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho đến khi được mở khóa. Hệ thống sẽ chặn khóa nếu người dùng đang có đơn cứu hộ hoạt động.`
            : `Tài khoản ${confirmTarget?.name} sẽ có thể đăng nhập lại vào MotoFix.`
        }
        confirmLabel={confirmTarget?.nextStatus === 'locked' ? 'Khóa tài khoản' : 'Mở khóa'}
        variant={confirmTarget?.nextStatus === 'locked' ? 'danger' : 'primary'}
        loading={statusMutation.isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
    </div>
  );
}
