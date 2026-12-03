import { ChevronRight, KeyRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import { Avatar, Badge, Card, ErrorState, Skeleton } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getRoleLabel, resolveActiveRole } from '@/utils/roles';
import { RoleSwitchCard } from '../components/RoleSwitchCard';
import { useCurrentUserProfile } from '../hooks/useCurrentUserProfile';
import styles from './AccountPage.module.css';

export function AccountPage() {
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile, isLoading, isError, error, refetch } = useCurrentUserProfile();

  const activeRole = resolveActiveRole(profile ?? sessionUser);
  const basePath =
    activeRole === 'ADMIN' ? '/admin' : activeRole === 'PROVIDER' ? '/provider' : '/customer';

  return (
    <div className={styles.layout}>
      <div className={styles.section}>
        <Card padding="lg">
          <div className={styles.hero}>
            <Avatar
              name={profile?.fullName || sessionUser?.fullName || sessionUser?.email}
              src={profile?.avatarUrl}
              size="lg"
            />
            <div className={styles.heroMeta}>
              <h2 className={styles.heroName}>
                {profile?.fullName || sessionUser?.fullName || 'Tài khoản MotoFix'}
              </h2>
              <p className={styles.heroEmail}>{profile?.email || sessionUser?.email}</p>
            </div>
            <Badge tone="primary" dot>
              {getRoleLabel(activeRole)}
            </Badge>
          </div>
        </Card>

        <Card padding="lg" className={styles.section}>
          <h3 className={styles.sectionTitle}>Thông tin tài khoản</h3>

          {isLoading ? (
            <div className={styles.skeletonStack}>
              <Skeleton height={18} width="65%" />
              <Skeleton height={18} width="80%" />
              <Skeleton height={18} width="55%" />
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
                <span className={styles.infoValue}>
                  {profile?.fullName || sessionUser?.fullName}
                </span>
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
                <span className={styles.infoValue}>{getRoleLabel(activeRole)}</span>
              </div>
              <div className={styles.infoRow}>
                <span className={styles.infoLabel}>Trạng thái</span>
                <span className={styles.infoValue}>
                  {profile?.status === 'active'
                    ? 'Đang hoạt động'
                    : profile?.status || 'Đang hoạt động'}
                </span>
              </div>
            </div>
          )}
        </Card>

        <div className={styles.menuList}>
          <Link to={`${basePath}/change-password`} className={styles.menuItem}>
            <KeyRound size={20} className={styles.menuIcon} aria-hidden="true" />
            <div className={styles.menuText}>
              <span className={styles.menuTitle}>Đổi mật khẩu</span>
              <span className={styles.menuDesc}>
                Cập nhật mật khẩu bảo vệ tài khoản MotoFix của bạn
              </span>
            </div>
            <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className={styles.asideStack}>
        <RoleSwitchCard
          rolesOverride={profile?.roles ?? sessionUser?.roles}
          currentRoleOverride={profile?.currentRole ?? sessionUser?.currentRole}
        />
      </div>
    </div>
  );
}
