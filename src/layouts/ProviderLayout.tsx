import { ClipboardList, Home, User, Wallet } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';

const PROVIDER_NAV: NavItem[] = [
  { to: '/provider', label: 'Trang chủ', icon: <Home size={19} />, end: true },
  { to: '/provider/bookings', label: 'Đơn của tôi', icon: <ClipboardList size={19} /> },
  { to: '/provider/revenue', label: 'Doanh thu', icon: <Wallet size={19} /> },
  { to: '/provider/account', label: 'Tài khoản', icon: <User size={19} /> },
];

export function ProviderLayout() {
  return (
    <AppShell
      theme="provider"
      workspaceLabel="ĐỐI TÁC THỢ"
      workspaceSubtitle="Không gian làm việc của thợ"
      navItems={PROVIDER_NAV}
    />
  );
}
