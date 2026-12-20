import { useEffect, useState } from 'react';
import { ClipboardList, Eye, RefreshCw, Search } from 'lucide-react';
import { normalizeApiError } from '@/api/errorHandler';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
} from '@/components/ui';
import { formatBackendDateTime } from '@/features/bookings/utils/phase08Utils';
import type { BookingStatus } from '@/types/booking';
import { useAdminBookingDetail, useAdminBookings } from '../hooks/useAdminManagement';
import styles from './AdminManagement.module.css';

function formatVnd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(Number(amount))) return '—';
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`;
}

const PAGE_SIZE = 10;

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'ACTIVE', label: 'Đang xử lý' },
  { value: 'SEARCHING', label: 'Đang tìm thợ' },
  { value: 'PROVIDER_EN_ROUTE', label: 'Thợ đang đến' },
  { value: 'INSPECTING', label: 'Đang kiểm tra xe' },
  { value: 'IN_PROGRESS', label: 'Đang sửa chữa' },
  { value: 'WAITING_PAYMENT', label: 'Chờ thanh toán' },
  { value: 'COMPLETED', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

function getStatusBadge(status: BookingStatus): {
  label: string;
  tone: 'neutral' | 'primary' | 'info' | 'success' | 'warning' | 'danger';
} {
  switch (status) {
    case 'COMPLETED':
      return { label: 'Hoàn thành', tone: 'success' };
    case 'CANCELLED':
      return { label: 'Đã hủy', tone: 'danger' };
    case 'WAITING_PAYMENT':
      return { label: 'Chờ thanh toán', tone: 'warning' };
    case 'IN_PROGRESS':
      return { label: 'Đang sửa chữa', tone: 'info' };
    case 'INSPECTING':
      return { label: 'Đang kiểm tra', tone: 'warning' };
    case 'PROVIDER_EN_ROUTE':
      return { label: 'Đang di chuyển', tone: 'info' };
    case 'SEARCHING':
      return { label: 'Đang tìm thợ', tone: 'primary' };
    default:
      return { label: 'Đã chọn thợ', tone: 'info' };
  }
}

export function AdminBookingsPage() {
  const [searchInput, setSearchInput] = useState('');
  const [appliedQ, setAppliedQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const listQuery = useAdminBookings({
    q: appliedQ,
    status: statusFilter,
    from: fromDate,
    to: toDate,
    page,
    size: PAGE_SIZE,
  });

  const detailQuery = useAdminBookingDetail(selectedId);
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

  return (
    <div className={styles.wrap}>
      <Card padding="lg">
        <div className={styles.filterRow}>
          <Input
            label="Tìm kiếm đơn cứu hộ"
            placeholder="Mã đơn, khách hàng, thợ, biển số..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleApplyFilter();
            }}
            leftIcon={<Search size={15} />}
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
          <Input
            label="Từ ngày"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
          />
          <Input
            label="Đến ngày"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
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
          <strong>Danh sách đơn cứu hộ toàn hệ thống</strong>
          <Badge tone="primary">{totalElements} đơn</Badge>
        </div>

        {listQuery.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton height={44} width="100%" />
            <Skeleton height={44} width="100%" />
            <Skeleton height={44} width="100%" />
          </div>
        ) : listQuery.isError ? (
          <ErrorState
            title="Không thể tải danh sách đơn cứu hộ"
            description={normalizeApiError(listQuery.error).message}
            onRetry={() => void listQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<ClipboardList size={28} />}
            title="Không tìm thấy đơn cứu hộ phù hợp"
            description="Thử thay đổi bộ lọc trạng thái hoặc khoảng thời gian."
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
                    <th>Mã đơn</th>
                    <th>Khách hàng</th>
                    <th>Thợ cứu hộ</th>
                    <th>Xe</th>
                    <th>Trạng thái</th>
                    <th>Thanh toán</th>
                    <th>Tạo lúc</th>
                    <th style={{ textAlign: 'right' }}>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const badge = getStatusBadge(item.status);
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className={styles.cellTitle}>{item.shortCode}</div>
                          <div className={styles.cellSub}>{item.address || '—'}</div>
                        </td>
                        <td>
                          <div className={styles.cellTitle}>{item.customerName || '—'}</div>
                          <div className={styles.cellSub}>{item.customerPhone || ''}</div>
                        </td>
                        <td>{item.providerBusinessName || 'Chưa phân công'}</td>
                        <td>
                          <div>
                            {[item.vehicleBrand, item.vehicleModel].filter(Boolean).join(' ') || '—'}
                          </div>
                          <div className={styles.cellSub}>{item.vehicleLicensePlate || ''}</div>
                        </td>
                        <td>
                          <Badge tone={badge.tone} dot>
                            {badge.label}
                          </Badge>
                        </td>
                        <td>{item.finalAmount != null ? formatVnd(item.finalAmount) : '—'}</td>
                        <td>{formatBackendDateTime(item.createdAt)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            leftIcon={<Eye size={14} />}
                            onClick={() => setSelectedId(item.id)}
                          >
                            Xem
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className={styles.mobileCards}>
              {items.map((item) => {
                const badge = getStatusBadge(item.status);
                return (
                  <div key={item.id} className={styles.mobileCard}>
                    <div className={styles.mobileTop}>
                      <strong>{item.shortCode}</strong>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <div className={styles.cellSub}>Khách: {item.customerName || '—'}</div>
                    <div className={styles.cellSub}>
                      Thợ: {item.providerBusinessName || 'Chưa phân công'}
                    </div>
                    <div className={styles.cellSub}>
                      {item.finalAmount != null ? formatVnd(item.finalAmount) : 'Chưa chốt giá'} ·{' '}
                      {formatBackendDateTime(item.createdAt)}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      fullWidth
                      leftIcon={<Eye size={14} />}
                      onClick={() => setSelectedId(item.id)}
                    >
                      Xem chi tiết
                    </Button>
                  </div>
                );
              })}
            </div>

            <div className={styles.paginationRow}>
              <span>
                Trang {page + 1} / {totalPages} ({totalElements} đơn)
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
        title={detailQuery.data ? `Chi tiết đơn ${detailQuery.data.shortCode}` : 'Chi tiết đơn cứu hộ'}
        eyebrow="Chế độ tra cứu (chỉ đọc)"
        wide
      >
        {detailQuery.isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton height={64} width="100%" />
            <Skeleton height={64} width="100%" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorState
            title="Không thể tải chi tiết đơn"
            description={normalizeApiError(detailQuery.error).message}
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailQuery.data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className={styles.readOnlyNote}>
              Quản trị viên chỉ tra cứu thông tin vận hành. Nội dung trò chuyện và cuộc gọi riêng tư
              không được hiển thị.
            </div>

            <div className={styles.detailGrid}>
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Khách hàng</span>
                <strong>{detailQuery.data.customer?.fullName || '—'}</strong>
                <span>{detailQuery.data.customer?.email || ''}</span>
                <span>{detailQuery.data.customer?.phone || ''}</span>
              </div>
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Thợ cứu hộ</span>
                <strong>{detailQuery.data.provider?.businessName || 'Chưa phân công'}</strong>
                <span>{detailQuery.data.provider?.phone || ''}</span>
                <span>{detailQuery.data.provider?.address || ''}</span>
              </div>
            </div>

            <div className={styles.infoBox}>
              <span className={styles.infoTitle}>Thông tin sự cố</span>
              <span>
                Trạng thái: <strong>{getStatusBadge(detailQuery.data.status).label}</strong>
              </span>
              <span>
                Xe:{' '}
                {[
                  detailQuery.data.vehicleBrand,
                  detailQuery.data.vehicleModel,
                  detailQuery.data.vehicleLicensePlate,
                ]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </span>
              <span>Địa chỉ: {detailQuery.data.address || '—'}</span>
              <span>Mô tả: {detailQuery.data.problemDescription || '—'}</span>
              <span>
                Thanh toán:{' '}
                {detailQuery.data.paymentMethod === 'CASH'
                  ? 'Tiền mặt'
                  : detailQuery.data.paymentMethod === 'BANK_TRANSFER'
                    ? 'Chuyển khoản'
                    : 'Chưa xác nhận'}{' '}
                · Tổng tiền:{' '}
                <strong>
                  {detailQuery.data.finalAmount != null
                    ? formatVnd(detailQuery.data.finalAmount)
                    : '—'}
                </strong>
              </span>
            </div>

            {detailQuery.data.quotes.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className={styles.infoTitle}>Báo giá ({detailQuery.data.quotes.length})</span>
                {detailQuery.data.quotes.map((q) => (
                  <div key={q.id} className={styles.quoteBox}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong>
                        v{q.version} · {q.status}
                      </strong>
                      <strong>{formatVnd(q.totalAmount)}</strong>
                    </div>
                    {q.diagnosisNote && <span className={styles.cellSub}>{q.diagnosisNote}</span>}
                  </div>
                ))}
              </div>
            )}

            {detailQuery.data.review && (
              <div className={styles.infoBox}>
                <span className={styles.infoTitle}>Đánh giá</span>
                <strong>{detailQuery.data.review.rating}/5 sao</strong>
                <span>{detailQuery.data.review.comment || 'Không có nhận xét'}</span>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
