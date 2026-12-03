import { RefreshCw } from 'lucide-react';
import { normalizeApiError } from '@/api/errorHandler';
import { Badge, Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { getRoleLabel, resolveActiveRole } from '@/utils/roles';
import styles from './WorkspacePlaceholderPage.module.css';

export interface WorkspacePlaceholderPageProps {
  heading: string;
  description: string;
}

export function WorkspacePlaceholderPage({ heading, description }: WorkspacePlaceholderPageProps) {
  const sessionUser = useAuthStore((state) => state.user);
  const wsStatus = useWebSocketStatus();
  const { data: profile, isLoading, isError, error, refetch, isFetching } = useCurrentUserProfile();

  const activeRole = resolveActiveRole(profile ?? sessionUser);

  return (
    <div className={styles.grid}>
      <Card padding="lg">
        <div className={styles.headerRow}>
          <div>
            <h2 className={styles.title}>{heading}</h2>
            <p className={styles.subtitle}>{description}</p>
          </div>
          <Badge tone="primary" dot>
            {getRoleLabel(activeRole)}
          </Badge>
        </div>

        {isLoading ? (
          <div className={styles.skeletonStack}>
            <Skeleton height={18} width="60%" />
            <Skeleton height={18} width="80%" />
            <Skeleton height={18} width="50%" />
          </div>
        ) : isError ? (
          <ErrorState
            title="Không thể tải thông tin tài khoản"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : (
          <div className={styles.infoList}>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Họ và tên</span>
              <span className={styles.infoValue}>{profile?.fullName || sessionUser?.fullName}</span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Email</span>
              <span className={styles.infoValue}>{profile?.email || sessionUser?.email}</span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Số điện thoại</span>
              <span className={styles.infoValue}>{profile?.phone || '—'}</span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Vai trò hiện tại</span>
              <span className={styles.infoValue}>{activeRole || '—'}</span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Quyền tài khoản</span>
              <span className={styles.infoValue}>
                {(profile?.roles ?? sessionUser?.roles ?? []).join(', ') || '—'}
              </span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Trạng thái tài khoản</span>
              <span className={styles.infoValue}>{profile?.status || 'active'}</span>
            </div>
          </div>
        )}

        <div className={styles.actions}>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={14} />}
            loading={isFetching}
            onClick={() => void refetch()}
          >
            Đồng bộ hồ sơ
          </Button>
        </div>
      </Card>

      <Card padding="lg" className={styles.statusCard}>
        <h3 className={styles.sectionTitle}>Nền tảng kỹ thuật Phase 01</h3>
        <Badge tone={wsStatus === 'connected' ? 'success' : 'warning'} dot>
          WebSocket STOMP: {wsStatus}
        </Badge>
        <p className={styles.note}>
          Khung điều hướng, xác thực JWT, khôi phục phiên qua HttpOnly Cookie, bộ nhớ đệm TanStack
          Query và kênh WebSocket STOMP đã được kích hoạt sẵn sàng cho các đợt nghiệp vụ tiếp theo.
        </p>
      </Card>
    </div>
  );
}
