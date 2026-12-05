import { LayoutDashboard, ShieldCheck, User } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Tổng quan', icon: <LayoutDashboard size={19} />, end: true },
  { to: '/admin/providers', label: 'Xét duyệt hồ sơ thợ', icon: <ShieldCheck size={19} /> },
  {
    to: '/admin/account',
    label: 'Tài khoản',
    icon: <User size={19} />,
    matchPaths: ['/admin/profile', '/admin/change-password'],
  },
];

const ADMIN_PAGE_TITLES: Record<string, string> = {
  '/admin': 'Tổng quan quản trị',
  '/admin/providers': 'Xét duyệt hồ sơ thợ',
  '/admin/account': 'Tài khoản quản trị viên',
  '/admin/profile': 'Thông tin cá nhân',
  '/admin/change-password': 'Đổi mật khẩu',
};

export function AdminLayout() {
  return (
    <AppShell
      theme="admin"
      workspaceLabel="QUẢN TRỊ VIÊN"
      workspaceSubtitle="Hệ thống xét duyệt đối tác MotoFix"
      navItems={ADMIN_NAV}
      pageTitleMap={ADMIN_PAGE_TITLES}
      showNotifications={false}
      showRealtimeBadge={false}
    />
  );
}
