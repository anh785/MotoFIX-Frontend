import { useEffect } from 'react';
import { ClipboardList, Home, User, Wallet } from 'lucide-react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { useProviderRealtimeSync } from '@/features/provider/hooks/useProviderRealtimeSync';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { useAuthStore } from '@/stores/authStore';
import { isProviderSelectedStatus } from '@/types/booking';
import { AppShell, type NavItem } from './AppShell';

const PROVIDER_NAV: NavItem[] = [
  { to: '/provider', label: 'Trang chủ', icon: <Home size={19} />, end: true },
  {
    to: '/provider/bookings',
    label: 'Đơn của tôi',
    icon: <ClipboardList size={19} />,
    matchPaths: ['/provider/offers', '/provider/accepted-offers', '/provider/bookings'],
  },
  { to: '/provider/revenue', label: 'Doanh thu', icon: <Wallet size={19} /> },
  {
    to: '/provider/account',
    label: 'Tài khoản',
    icon: <User size={19} />,
    matchPaths: [
      '/provider/profile',
      '/provider/provider-profile',
      '/provider/reviews',
      '/provider/change-password',
    ],
  },
];

const PROVIDER_PAGE_TITLES: Record<string, string> = {
  '/provider': 'Yêu cầu cứu hộ',
  '/provider/bookings': 'Đơn của tôi',
  '/provider/revenue': 'Doanh thu',
  '/provider/account': 'Tài khoản',
  '/provider/profile': 'Thông tin cá nhân',
  '/provider/provider-profile': 'Hồ sơ thợ sửa xe',
  '/provider/reviews': 'Đánh giá khách hàng',
  '/provider/change-password': 'Đổi mật khẩu',
};

export function ProviderLayout() {
  const userId = useAuthStore((state) => state.user?.id);
  const { data: providerProfile } = useProviderProfile();
  const { data: activeBooking } = useActiveBooking();

  useProviderRealtimeSync(providerProfile?.id);
  useActiveBookingSync(activeBooking?.id);
  useRealtimeNotifications({ booking: activeBooking });

  const isTrackingForActiveJob =
    isProviderSelectedStatus(activeBooking?.status) ||
    activeBooking?.status === 'PROVIDER_EN_ROUTE';

  useEffect(() => {
    const canTrack =
      Boolean(userId) &&
      providerProfile?.approvalStatus === 'APPROVED' &&
      (providerProfile.isActive === true || isTrackingForActiveJob);

    if (canTrack && userId) {
      providerLocationService.startTracking(userId);
    } else {
      providerLocationService.stopTracking();
    }
  }, [userId, providerProfile?.approvalStatus, providerProfile?.isActive, isTrackingForActiveJob]);

  useEffect(() => {
    return () => {
      providerLocationService.stopTracking();
    };
  }, []);

  return (
    <AppShell
      theme="provider"
      workspaceLabel="ĐỐI TÁC THỢ"
      workspaceSubtitle="Không gian làm việc của thợ"
      navItems={PROVIDER_NAV}
      pageTitleMap={PROVIDER_PAGE_TITLES}
      footer={<SiteFooter />}
    />
  );
}
