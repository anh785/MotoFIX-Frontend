import { useEffect } from 'react';
import { ClipboardList, Home, User, Wallet } from 'lucide-react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { getSiteInfoTitles } from '@/components/layout/siteInfo';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { useProviderRealtimeSync } from '@/features/provider/hooks/useProviderRealtimeSync';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { useAuthStore } from '@/stores/authStore';
import { AppShell, type NavItem } from './AppShell';
import { FlowLayout } from './FlowLayout';

const PROVIDER_NAV: NavItem[] = [
  {
    to: '/provider',
    label: 'Trang chủ',
    icon: <Home size={19} />,
    end: true,
    matchPaths: ['/provider/offers'],
  },
  {
    to: '/provider/bookings',
    label: 'Đơn của tôi',
    icon: <ClipboardList size={19} />,
    matchPaths: ['/provider/accepted-offers'],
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
  ...getSiteInfoTitles('/provider'),
  '/provider': 'Yêu cầu cứu hộ',
  '/provider/bookings': 'Đơn của tôi',
  '/provider/revenue': 'Doanh thu',
  '/provider/account': 'Tài khoản',
  '/provider/profile': 'Thông tin cá nhân',
  '/provider/provider-profile': 'Hồ sơ thợ sửa xe',
  '/provider/reviews': 'Đánh giá khách hàng',
  '/provider/change-password': 'Đổi mật khẩu',
};

function ProviderLayoutInner() {
  const isJobDetail = useMatch('/provider/bookings/:bookingId');
  const location = useLocation();
  const detailNavState = location.state as {
    returnTo?: string;
    returnLabel?: string;
    scrollY?: number;
  } | null;
  const userId = useAuthStore((state) => state.user?.id);
  const { data: providerProfile } = useProviderProfile();
  const { data: activeBooking } = useActiveBooking();

  useProviderRealtimeSync(providerProfile?.id);
  useActiveBookingSync(activeBooking?.id);
  useRealtimeNotifications({ booking: activeBooking });

  const isTrackingForActiveJob = Boolean(
    activeBooking && activeBooking.status !== 'COMPLETED' && activeBooking.status !== 'CANCELLED',
  );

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

  if (isJobDetail) {
    return (
      <FlowLayout
        title="Chi tiết đơn cứu hộ"
        subtitle="MotoFix · Đối tác thợ"
        theme="provider"
        backTo={detailNavState?.returnTo || '/provider/bookings'}
        backLabel={detailNavState?.returnLabel || 'Về Đơn của tôi'}
        backState={
          typeof detailNavState?.scrollY === 'number'
            ? { restoreScrollY: detailNavState.scrollY }
            : undefined
        }
      >
        <Outlet />
      </FlowLayout>
    );
  }

  return (
    <AppShell
      theme="provider"
      workspaceLabel="ĐỐI TÁC THỢ"
      workspaceSubtitle="Không gian làm việc của thợ"
      navItems={PROVIDER_NAV}
      pageTitleMap={PROVIDER_PAGE_TITLES}
      displayNameOverride={providerProfile?.businessName}
      footer={<SiteFooter />}
    />
  );
}

export function ProviderLayout() {
  return <ProviderLayoutInner />;
}
