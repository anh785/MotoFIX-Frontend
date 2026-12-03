import { useEffect, useState, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { notifyApiError } from '@/api/errorHandler';
import { Avatar, Badge, BrandLogo, Button, ConfirmDialog, type BrandTheme } from '@/components/ui';
import { performLogout } from '@/features/auth/services/sessionManager';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';
import { getRoleLabel, resolveActiveRole } from '@/utils/roles';
import styles from './AppShell.module.css';

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

export interface AppShellProps {
  theme: BrandTheme;
  workspaceLabel: string;
  workspaceSubtitle: string;
  navItems: NavItem[];
}

function formatWsBadge(status: ReturnType<typeof useWebSocketStatus>): {
  tone: 'success' | 'warning' | 'neutral';
  label: string;
} {
  switch (status) {
    case 'connected':
      return { tone: 'success', label: 'Realtime: Đã kết nối' };
    case 'connecting':
    case 'reconnecting':
      return { tone: 'warning', label: 'Realtime: Đang kết nối' };
    default:
      return { tone: 'neutral', label: 'Realtime: Ngoại tuyến' };
  }
}

export function AppShell({ theme, workspaceLabel, workspaceSubtitle, navItems }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const wsStatus = useWebSocketStatus();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  const activeNav = navItems.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
  );
  const pageTitle = activeNav?.label ?? workspaceLabel;
  const activeRole = resolveActiveRole(user);
  const wsBadge = formatWsBadge(wsStatus);

  const handleLogoutConfirm = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performLogout();
      setConfirmOpen(false);
      toast.success('Đã đăng xuất');
      navigate('/login', { replace: true });
    } catch (error) {
      setConfirmOpen(false);
      notifyApiError(error, 'Không thể đăng xuất lúc này.');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Điều hướng chính">
        <div className={styles.sidebarBrand}>
          <BrandLogo theme={theme} subtitle={workspaceLabel} />
        </div>

        <span className={styles.sideCaption}>Điều hướng</span>
        <nav className={styles.sideMenu}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cn(styles.sideLink, isActive && styles.sideLinkActive)}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.wsRow}>
            <span>Trạng thái kênh</span>
          </div>
          <Badge tone={wsBadge.tone} dot>
            {wsBadge.label}
          </Badge>
          <Button
            variant="danger"
            size="sm"
            fullWidth
            leftIcon={<LogOut size={15} />}
            onClick={() => setConfirmOpen(true)}
          >
            Đăng xuất
          </Button>
        </div>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topLeft}>
            <div className={styles.mobileBrand}>
              <BrandLogo theme={theme} />
            </div>
            <div className={styles.pageHeading}>
              <h1 className={styles.headerTitle}>{pageTitle}</h1>
              <p className={styles.headerSubtitle}>{workspaceSubtitle}</p>
            </div>
          </div>

          <div className={styles.topRight}>
            <div className={styles.userChip}>
              <div className={styles.userMeta}>
                <span className={styles.userName}>{user?.fullName || user?.email}</span>
                <span className={styles.userRole}>{getRoleLabel(activeRole)}</span>
              </div>
              <Avatar name={user?.fullName || user?.email} size="md" />
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={<LogOut size={15} />}
              onClick={() => setConfirmOpen(true)}
              aria-label="Đăng xuất"
            >
              <span className={styles.logoutText}>Đăng xuất</span>
            </Button>
          </div>
        </header>

        <main className={styles.content}>
          <Outlet />
        </main>
      </div>

      <nav className={styles.mobileNav} aria-label="Điều hướng di động">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(styles.mobileNavLink, isActive && styles.mobileNavLinkActive)
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <ConfirmDialog
        open={confirmOpen}
        title="Đăng xuất tài khoản"
        description="Bạn có chắc chắn muốn kết thúc phiên đăng nhập hiện tại trên MotoFix?"
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
        variant="danger"
        loading={loggingOut}
        onConfirm={handleLogoutConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
