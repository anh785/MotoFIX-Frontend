import { useEffect, useLayoutEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { notifyApiError } from '@/api/errorHandler';
import { Avatar, Badge, BrandLogo, Button, ConfirmDialog, type BrandTheme } from '@/components/ui';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { performLogout } from '@/features/auth/services/sessionManager';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';
import { getDefaultRouteForRole, getRoleLabel, resolveActiveRole } from '@/utils/roles';
import styles from './AppShell.module.css';

export interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  matchPaths?: string[];
  pageTitle?: string;
}

export interface AppShellProps {
  theme: BrandTheme;
  workspaceLabel: string;
  workspaceSubtitle: string;
  navItems: NavItem[];
  pageTitleMap?: Record<string, string>;
  footer?: ReactNode;
  displayNameOverride?: string | null;
  showNotifications?: boolean;
  showRealtimeBadge?: boolean;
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

function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.to || (!item.end && pathname.startsWith(`${item.to}/`))) {
    return true;
  }
  if (item.matchPaths) {
    return item.matchPaths.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  }
  return false;
}

export function AppShell({
  theme,
  workspaceLabel,
  workspaceSubtitle,
  navItems,
  pageTitleMap,
  footer,
  displayNameOverride,
  showNotifications = true,
  showRealtimeBadge = true,
}: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile } = useCurrentUserProfile();
  const wsStatus = useWebSocketStatus();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useLayoutEffect(() => {
    const restoreScrollY = (location.state as { restoreScrollY?: number } | null)?.restoreScrollY;
    if (typeof restoreScrollY === 'number') {
      window.scrollTo({ top: restoreScrollY, left: 0, behavior: 'auto' });
      const raf = window.requestAnimationFrame(() => {
        window.scrollTo({ top: restoreScrollY, left: 0, behavior: 'auto' });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    return undefined;
  }, [location.pathname, location.key, location.state]);

  const handleNavItemClick = (event: MouseEvent<HTMLAnchorElement>, item: NavItem) => {
    if (location.pathname !== item.to) return;
    event.preventDefault();
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    document.body.dataset.theme = theme;
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = theme === 'provider' ? '#1976D2' : '#E53935';
    }
  }, [theme]);

  const activeNav = navItems.find((item) => isNavItemActive(location.pathname, item));
  const pageTitle = pageTitleMap?.[location.pathname] ?? activeNav?.label ?? workspaceLabel;
  const workspaceRole = theme === 'admin' ? 'ADMIN' : resolveActiveRole(profile ?? sessionUser);
  const homePath = getDefaultRouteForRole(workspaceRole);
  const accountPath = `${homePath}/account`;
  const displayName =
    displayNameOverride?.trim() || profile?.fullName || sessionUser?.fullName || sessionUser?.email || '';
  const avatarUrl = profile?.avatarUrl ?? null;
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
          <Link to={homePath} className={styles.brandLink} aria-label="Trang chủ MotoFix">
            <BrandLogo theme={theme} subtitle={workspaceLabel} />
          </Link>
        </div>

        <span className={styles.sideCaption}>Điều hướng</span>
        <nav className={styles.sideMenu}>
          {navItems.map((item) => {
            const active = isNavItemActive(location.pathname, item);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={(event) => handleNavItemClick(event, item)}
                className={cn(styles.sideLink, active && styles.sideLinkActive)}
              >
                {item.icon}
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className={styles.sidebarFooter}>
          {showRealtimeBadge && (
            <Badge tone={wsBadge.tone} dot>
              {wsBadge.label}
            </Badge>
          )}
          <Button
            variant="secondary"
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
            <Link to={homePath} className={styles.mobileBrand} aria-label="Trang chủ MotoFix">
              <BrandLogo theme={theme} />
            </Link>
            <div className={styles.pageHeading}>
              <h1 className={styles.headerTitle}>{pageTitle}</h1>
              <p className={styles.headerSubtitle}>{workspaceSubtitle}</p>
            </div>
          </div>

          <div className={styles.topRight}>
            {showNotifications && <NotificationBell />}
            <Link to={accountPath} className={styles.userChip} aria-label="Mở trang tài khoản">
              <div className={styles.userMeta}>
                <span className={styles.userName}>{displayName}</span>
                <span className={styles.userRole}>{getRoleLabel(workspaceRole)}</span>
              </div>
              <Avatar name={displayName} src={avatarUrl} size="md" />
            </Link>
          </div>
        </header>

        <main className={cn(styles.content, !footer && styles.contentNoFooter)}>
          <Outlet />
        </main>

        {footer}
      </div>

      <nav className={styles.mobileNav} aria-label="Điều hướng di động">
        {navItems.map((item) => {
          const active = isNavItemActive(location.pathname, item);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={(event) => handleNavItemClick(event, item)}
              className={cn(styles.mobileNavLink, active && styles.mobileNavLinkActive)}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          );
        })}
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
