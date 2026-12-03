import { ClipboardList, Home, User } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';

const CUSTOMER_NAV: NavItem[] = [
  { to: '/customer', label: 'Trang chủ', icon: <Home size={19} />, end: true },
  { to: '/customer/bookings', label: 'Đơn của tôi', icon: <ClipboardList size={19} /> },
  { to: '/customer/account', label: 'Tài khoản', icon: <User size={19} /> },
];

export function CustomerLayout() {
  return (
    <AppShell
      theme="customer"
      workspaceLabel="KHÁCH HÀNG"
      workspaceSubtitle="Cứu hộ xe máy lưu động"
      navItems={CUSTOMER_NAV}
    />
  );
}
