import { useState } from 'react';
import {
  Bike,
  Building2,
  ChevronRight,
  FileText,
  HelpCircle,
  KeyRound,
  LogOut,
  Pencil,
  ShieldCheck,
  Star,
  User,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError, notifyApiError } from '@/api/errorHandler';
import { Avatar, Badge, Button, ConfirmDialog, ErrorState, Modal, Skeleton } from '@/components/ui';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { useVehicles } from '@/features/vehicles/hooks/useVehicles';
import { useAuthStore } from '@/stores/authStore';
import { useAnalyticsConsentStore } from '@/stores/analyticsConsentStore';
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
  const isProvider = activeRole === 'PROVIDER';
  const isAdmin = activeRole === 'ADMIN';

  const { data: vehicles = [] } = useVehicles(isCustomer);
  const { data: providerProfile } = useProviderProfile(isCustomer || isProvider);

  const [infoModal, setInfoModal] = useState<'policy' | 'faq' | 'privacy' | null>(null);
  const analyticsConsent = useAnalyticsConsentStore((state) => state.consent);
  const setAnalyticsConsent = useAnalyticsConsentStore((state) => state.setConsent);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const basePath =
    activeRole === 'ADMIN' ? '/admin' : activeRole === 'PROVIDER' ? '/provider' : '/customer';
  const displayName = isProvider
    ? providerProfile?.businessName?.trim() ||
    profile?.fullName ||
    sessionUser?.fullName ||
    'Tài khoản MotoFix'
    : profile?.fullName || sessionUser?.fullName || 'Tài khoản MotoFix';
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
          {isCustomer || isProvider ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {isProvider && providerProfile && providerProfile.approvalStatus !== 'APPROVED' && (
                <Badge
                  tone={providerProfile.approvalStatus === 'REJECTED' ? 'danger' : 'warning'}
                  dot
                >
                  {providerProfile.approvalStatus === 'REJECTED' ? 'Bị từ chối' : 'Chờ duyệt'}
                </Badge>
              )}
              {!isProvider && (
                <Link
                  to={`${basePath}/profile`}
                  className={styles.profileEditSmall}
                  aria-label="Chỉnh sửa hồ sơ"
                  title="Chỉnh sửa thông tin cá nhân"
                >
                  <Pencil size={17} />
                </Link>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <Badge tone="primary" dot>
                {getRoleLabel(activeRole)}
              </Badge>
              {!isProvider && (
                <Link
                  to={`${basePath}/profile`}
                  className={styles.profileEditSmall}
                  aria-label="Chỉnh sửa hồ sơ"
                  title="Chỉnh sửa thông tin cá nhân"
                >
                  <Pencil size={17} />
                </Link>
              )}
            </div>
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

        {(isCustomer || isProvider || isAdmin) && (
          <Link to={`${basePath}/profile`} className={styles.menuItem}>
            <span className={styles.menuIconBox} aria-hidden="true">
              <User size={19} />
            </span>
            <span className={styles.menuText}>
              <span className={styles.menuTitle}>Thông tin cá nhân</span>
              <small className={styles.menuDesc}>Chỉnh sửa hồ sơ và ảnh đại diện</small>
            </span>
            <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
          </Link>
        )}

        {isCustomer && (
          <>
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

            <Link to="/customer/provider-register" className={styles.menuItem}>
              <span className={styles.menuIconBox} aria-hidden="true">
                <Building2 size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>
                  {providerProfile ? 'Hồ sơ thợ sửa xe' : 'Đăng ký làm thợ sửa xe'}
                </span>
                <small className={styles.menuDesc}>
                  {providerProfile
                    ? providerProfile.approvalStatus === 'APPROVED'
                      ? 'Đã phê duyệt · Có thể chuyển sang chế độ Thợ'
                      : providerProfile.approvalStatus === 'REJECTED'
                        ? 'Hồ sơ bị từ chối · Nhấn để cập nhật và gửi lại'
                        : 'Đang chờ quản trị viên xét duyệt hồ sơ'
                    : 'Nộp thông tin cơ sở và giấy tờ để nhận đơn cứu hộ'}
                </small>
              </span>
              {providerProfile && (
                <Badge
                  tone={
                    providerProfile.approvalStatus === 'APPROVED'
                      ? 'success'
                      : providerProfile.approvalStatus === 'REJECTED'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {providerProfile.approvalStatus === 'APPROVED'
                    ? 'Đã duyệt'
                    : providerProfile.approvalStatus === 'REJECTED'
                      ? 'Từ chối'
                      : 'Chờ duyệt'}
                </Badge>
              )}
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </Link>
          </>
        )}

        {isProvider && (
          <>
            <Link to="/provider/provider-profile" className={styles.menuItem}>
              <span className={styles.menuIconBox} aria-hidden="true">
                <Building2 size={19} />
              </span>
              <span className={styles.menuText}>
                <span className={styles.menuTitle}>Hồ sơ thợ sửa xe</span>
                <small className={styles.menuDesc}>
                  {providerProfile
                    ? `${providerProfile.businessName || 'Cơ sở sửa xe'} · Bán kính ${providerProfile.serviceRadiusKm ?? 5} km`
                    : 'Cập nhật địa chỉ cơ sở, giấy tờ và bán kính phục vụ'}
                </small>
              </span>
              <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
            </Link>

            {providerProfile && (
              <Link
                to="/provider/reviews"
                className={styles.menuItem}
                aria-label="Đánh giá của thợ"
              >
                <span className={styles.menuIconBox} aria-hidden="true">
                  <Star size={19} />
                </span>
                <span className={styles.menuText}>
                  <span className={styles.menuTitle}>Đánh giá khách hàng</span>
                  <small className={styles.menuDesc}>
                    {providerProfile.ratingAvg != null
                      ? `${providerProfile.ratingAvg.toFixed(1)} / 5.0 · ${providerProfile.ratingCount} lượt đánh giá`
                      : `Chưa có điểm trung bình · ${providerProfile.ratingCount} lượt đánh giá`}
                  </small>
                </span>
                <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
              </Link>
            )}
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

        {(isCustomer || isProvider) && (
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

        <button type="button" className={styles.menuItem} onClick={() => setInfoModal('privacy')}>
          <span className={styles.menuIconBox} aria-hidden="true">
            <ShieldCheck size={19} />
          </span>
          <span className={styles.menuText}>
            <span className={styles.menuTitle}>Quyền riêng tư &amp; Phân tích</span>
            <small className={styles.menuDesc}>
              {analyticsConsent === 'granted'
                ? 'Đang bật · Đo lường hiệu năng ẩn danh'
                : analyticsConsent === 'denied'
                  ? 'Đang tắt · Không gửi dữ liệu phân tích'
                  : 'Chưa chọn · Nhấn để thiết lập tùy chọn'}
            </small>
          </span>
          <ChevronRight size={18} className={styles.menuChevron} aria-hidden="true" />
        </button>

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
        title={
          infoModal === 'policy'
            ? 'Chính sách sử dụng MotoFix'
            : infoModal === 'privacy'
              ? 'Quyền riêng tư & Phân tích'
              : 'Câu hỏi thường gặp'
        }
        footer={
          infoModal === 'privacy' ? (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button
                type="button"
                variant={analyticsConsent === 'denied' ? 'primary' : 'secondary'}
                onClick={() => {
                  setAnalyticsConsent('denied');
                  setInfoModal(null);
                  toast.success('Đã tắt thu thập dữ liệu phân tích.');
                }}
              >
                Tắt phân tích
              </Button>
              <Button
                type="button"
                variant={analyticsConsent === 'granted' ? 'primary' : 'secondary'}
                onClick={() => {
                  setAnalyticsConsent('granted');
                  setInfoModal(null);
                  toast.success('Đã bật phân tích ẩn danh.');
                }}
              >
                Cho phép phân tích
              </Button>
            </div>
          ) : (
            <Button onClick={() => setInfoModal(null)}>Đóng</Button>
          )
        }
      >
        {infoModal === 'policy' ? (
          <p>
            MotoFix cam kết bảo mật thông tin tài khoản, phương tiện và lịch sử cứu hộ của khách
            hàng. Mọi thao tác báo giá và thanh toán đều được xác nhận rõ ràng trước khi hoàn tất.
          </p>
        ) : infoModal === 'privacy' ? (
          <p>
            MotoFix chỉ sử dụng Google Analytics 4 ẩn danh để theo dõi tình trạng ổn định và hiệu
            năng ứng dụng. Hệ thống tuyệt đối không thu thập email, số điện thoại, tọa độ GPS, địa
            chỉ, mật khẩu hay token xác thực.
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
