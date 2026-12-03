import { LayoutDashboard, ShieldCheck, User } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Tổng quan', icon: <LayoutDashboard size={19} />, end: true },
  { to: '/admin/providers', label: 'Duyệt thợ', icon: <ShieldCheck size={19} /> },
  { to: '/admin/account', label: 'Tài khoản', icon: <User size={19} /> },
];

export function AdminLayout() {
  return (
    <AppShell
      theme="admin"
      workspaceLabel="QUẢN TRỊ VIÊN"
      workspaceSubtitle="Hệ thống điều hành MotoFix"
      navItems={ADMIN_NAV}
    />
  );
}
