import { useState } from 'react';
import {
  Bike,
  ChevronRight,
  FileText,
  HelpCircle,
  KeyRound,
  LogOut,
  Pencil,
  User,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError, notifyApiError } from '@/api/errorHandler';
import { Avatar, Badge, Button, ConfirmDialog, ErrorState, Modal, Skeleton } from '@/components/ui';
import { useVehicles } from '@/features/vehicles/hooks/useVehicles';
import { useAuthStore } from '@/stores/authStore';
import { getRoleLabel, resolveActiveRole } from '@/utils/roles';
import { RoleSwitchCard } from '../components/RoleSwitchCard';
import { useCurrentUserProfile } from '../hooks/useCurrentUserProfile';
import { performLogout } from '../services/sessionManager';
import styles from './AccountPage.module.css';

export function AccountPage() {
  const navigate = useNavigate();
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile, isLoading, isError, error, refetch } = useCurrentUserProfile();
  const activeRole = resolveActiveRole(profile ?? sessionUser);
  const isCustomer = activeRole === 'CUSTOMER';

  const { data: vehicles = [] } = useVehicles();

  const [infoModal, setInfoModal] = useState<'policy' | 'faq' | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const basePath =
    activeRole === 'ADMIN' ? '/admin' : activeRole === 'PROVIDER' ? '/provider' : '/customer';
  const displayName = profile?.fullName || sessionUser?.fullName || 'Tài khoản MotoFix';
  const contactLine = [profile?.phone, profile?.email || sessionUser?.email]
    .filter(Boolean)
    .join(' · ');

  const handleLogoutConfirm = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performLogout();
      setLogoutOpen(false);
      toast.success('Đã đăng xuất');
      navigate('/login', { replace: true });
    } catch (err) {
      setLogoutOpen(false);
      notifyApiError(err, 'Không thể đăng xuất lúc này.');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className={styles.accountRefined}>
      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Tài khoản</h2>
        <p className={styles.pageSubtitle}>Thông tin và các tiện ích của bạn.</p>
      </div>

      {isLoading ? (
        <div className={styles.accountHero}>
          <Skeleton height={59} width={59} borderRadius="9999px" />
          <div className={styles.skeletonMeta}>
            <Skeleton height={20} width="45%" />
            <Skeleton height={15} width="65%" />
          </div>
        </div>
      ) : isError ? (
        <div className={styles.errorHeroCard}>
          <ErrorState
            title="Không thể tải thông tin tài khoản"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        </div>
      ) : (
        <div className={styles.accountHero}>
          <Avatar
            name={displayName}
            src={profile?.avatarUrl}
            size="lg"
            className={styles.heroAvatar}
          />
          <div className={styles.heroMeta}>
            <h3 className={styles.heroName}>{displayName}</h3>
            <p className={styles.heroSub}>{contactLine}</p>
          </div>
          {isCustomer ? (
            <Link
              to="/customer/profile"
              className={styles.profileEditSmall}
              aria-label="Chỉnh sửa hồ sơ"
              title="Chỉnh sửa thông tin cá nhân"
            >
              <Pencil size={17} />
            </Link>
          ) : (
            <Badge tone="primary" dot>
              {getRoleLabel(activeRole)}
            </Badge>
          )}
        </div>
      )}

      <div className={styles.accountRoleSlot}>
        <RoleSwitchCard
          rolesOverride={profile?.roles ?? sessionUser?.roles}
          currentRoleOverride={profile?.currentRole ?? sessionUser?.currentRole}
        />
      </div>

      <div className={styles.accountMenu}>
        <div className={styles.menuGroupHeader}>
          <h3>Cá nhân</h3>
        </div>

        {isCustomer && (
          <>
            <Link to="/customer/profile" className={styles.menuItem}>
              <span className={styles.menuIconBox} aria-hidden="true">
                <User size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>Thông tin cá nhân</span>
                <small className={styles.menuDesc}>Chỉnh sửa hồ sơ và ảnh đại diện</small>
              </span>
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </Link>

            <Link to="/customer/vehicles" className={styles.menuItem}>
              <span className={styles.menuIconBox} aria-hidden="true">
                <Bike size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>Xe của tôi</span>
                <small className={styles.menuDesc}>
                  {vehicles.length} xe đã lưu · thêm, sửa, xóa
                </small>
              </span>
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </Link>
          </>
        )}

        <Link to={`${basePath}/change-password`} className={styles.menuItem}>
          <span className={styles.menuIconBox} aria-hidden="true">
            <KeyRound size={19} />
          </span>
          <span className={styles.menuText}>
            <span className={styles.menuTitle}>Đổi mật khẩu</span>
            <small className={styles.menuDesc}>Cập nhật mật khẩu bảo vệ tài khoản MotoFix</small>
          </span>
          <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
        </Link>

        <div className={`${styles.menuGroupHeader} ${styles.menuGroupDivider}`}>
          <h3>Khác</h3>
        </div>

        {isCustomer && (
          <>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => setInfoModal('policy')}
            >
              <span className={styles.menuIconBox} aria-hidden="true">
                <FileText size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>Chính sách</span>
                <small className={styles.menuDesc}>Quy định bảo mật và giao dịch cứu hộ</small>
              </span>
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </button>

            <button type="button" className={styles.menuItem} onClick={() => setInfoModal('faq')}>
              <span className={styles.menuIconBox} aria-hidden="true">
                <HelpCircle size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>Câu hỏi thường gặp</span>
                <small className={styles.menuDesc}>Hướng dẫn sử dụng dịch vụ MotoFix</small>
              </span>
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </button>
          </>
        )}

        <button type="button" className={styles.menuItem} onClick={() => setLogoutOpen(true)}>
          <span className={styles.menuIconBox} aria-hidden="true">
            <LogOut size={19} />
          </span>
          <span className={styles.menuText}>
            <span className={styles.menuTitle}>Đăng xuất</span>
            <small className={styles.menuDesc}>Kết thúc phiên đăng nhập trên thiết bị này</small>
          </span>
          <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
        </button>
      </div>

      <Modal
        open={Boolean(infoModal)}
        onClose={() => setInfoModal(null)}
        title={infoModal === 'policy' ? 'Chính sách sử dụng MotoFix' : 'Câu hỏi thường gặp'}
        footer={<Button onClick={() => setInfoModal(null)}>Đóng</Button>}
      >
        {infoModal === 'policy' ? (
          <p>
            MotoFix cam kết bảo mật thông tin tài khoản, phương tiện và lịch sử cứu hộ của khách
            hàng. Mọi thao tác báo giá và thanh toán đều được xác nhận rõ ràng trước khi hoàn tất.
          </p>
        ) : (
          <p>
            Bạn có thể lưu sẵn thông tin xe tại mục Xe của tôi để điền nhanh khi cần gọi cứu hộ, và
            chủ động đổi mật khẩu định kỳ tại mục Đổi mật khẩu.
          </p>
        )}
      </Modal>

      <ConfirmDialog
        open={logoutOpen}
        title="Đăng xuất tài khoản"
        description="Bạn có chắc chắn muốn kết thúc phiên đăng nhập hiện tại trên MotoFix?"
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
        variant="danger"
        loading={loggingOut}
        onConfirm={handleLogoutConfirm}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
