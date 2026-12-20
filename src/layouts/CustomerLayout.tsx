import { ClipboardList, Home, User } from 'lucide-react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { getSiteInfoTitles } from '@/components/layout/siteInfo';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { AppShell, type NavItem } from './AppShell';

const CUSTOMER_NAV: NavItem[] = [
  { to: '/customer', label: 'Trang chủ', icon: <Home size={19} />, end: true },
  { to: '/customer/bookings', label: 'Đơn của tôi', icon: <ClipboardList size={19} /> },
  {
    to: '/customer/account',
    label: 'Tài khoản',
    icon: <User size={19} />,
    matchPaths: [
      '/customer/profile',
      '/customer/vehicles',
      '/customer/provider-register',
      '/customer/change-password',
    ],
  },
];

const CUSTOMER_PAGE_TITLES: Record<string, string> = {
  ...getSiteInfoTitles('/customer'),
  '/customer': 'Trang chủ',
  '/customer/bookings': 'Đơn của tôi',
  '/customer/account': 'Tài khoản',
  '/customer/profile': 'Thông tin cá nhân',
  '/customer/vehicles': 'Xe của tôi',
  '/customer/provider-register': 'Đăng ký làm thợ',
  '/customer/change-password': 'Đổi mật khẩu',
};

function CustomerLayoutInner() {
  useRealtimeNotifications();

  return (
    <AppShell
      theme="customer"
      workspaceLabel="KHÁCH HÀNG"
      workspaceSubtitle="Cứu hộ xe máy lưu động"
      navItems={CUSTOMER_NAV}
      pageTitleMap={CUSTOMER_PAGE_TITLES}
      footer={<SiteFooter />}
    />
  );
}

export function CustomerLayout() {
  return <CustomerLayoutInner />;
}
