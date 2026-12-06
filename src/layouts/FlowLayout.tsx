import { useLayoutEffect, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import logoMarkBlue from '@/assets/images/logo-mark-blue.png';
import logoMarkRed from '@/assets/images/logo-mark.png';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { cn } from '@/utils/cn';
import styles from './FlowLayout.module.css';

export interface FlowLayoutProps {
  title: string;
  subtitle?: string;
  backTo: string;
  backLabel?: string;
  backState?: unknown;
  fullBleed?: boolean;
  theme?: 'customer' | 'provider';
  children: ReactNode;
}

export function FlowLayout({
  title,
  subtitle = 'MotoFix · Khách hàng',
  backTo,
  backLabel = 'Quay lại',
  backState,
  fullBleed = false,
  theme = 'customer',
  children,
}: FlowLayoutProps) {
  const isProvider = theme === 'provider';
  const location = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);

  return (
    <div className={styles.flowShell} data-theme={theme}>
      <header className={styles.flowTopbar}>
        <Link
          to={backTo}
          state={backState}
          className={styles.flowBack}
          aria-label={backLabel}
          title={backLabel}
        >
          <ArrowLeft size={19} />
        </Link>

        <div className={styles.flowHeading}>
          <strong className={styles.flowTitle}>{title}</strong>
          <small className={styles.flowSubtitle}>{subtitle}</small>
        </div>

        <NotificationBell />

        <Link
          to={isProvider ? '/provider' : '/customer'}
          className={styles.flowBrandMark}
          aria-label="Về trang chủ MotoFix"
        >
          <img src={isProvider ? logoMarkBlue : logoMarkRed} alt="MotoFix" />
        </Link>
      </header>

      <main className={cn(styles.flowPage, fullBleed && styles.flowPageFullBleed)}>{children}</main>
    </div>
  );
}
