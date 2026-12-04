import { type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import logoMarkRed from '@/assets/images/logo-mark.png';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { cn } from '@/utils/cn';
import styles from './FlowLayout.module.css';

export interface FlowLayoutProps {
  title: string;
  subtitle?: string;
  backTo: string;
  backLabel?: string;
  fullBleed?: boolean;
  children: ReactNode;
}

export function FlowLayout({
  title,
  subtitle = 'MotoFix · Khách hàng',
  backTo,
  backLabel = 'Quay lại',
  fullBleed = false,
  children,
}: FlowLayoutProps) {
  return (
    <div className={styles.flowShell}>
      <header className={styles.flowTopbar}>
        <Link to={backTo} className={styles.flowBack} aria-label={backLabel} title={backLabel}>
          <ArrowLeft size={19} />
        </Link>

        <div className={styles.flowHeading}>
          <strong className={styles.flowTitle}>{title}</strong>
          <small className={styles.flowSubtitle}>{subtitle}</small>
        </div>

        <NotificationBell />

        <Link to="/customer" className={styles.flowBrandMark} aria-label="Về trang chủ MotoFix">
          <img src={logoMarkRed} alt="MotoFix" />
        </Link>
      </header>

      <main className={cn(styles.flowPage, fullBleed && styles.flowPageFullBleed)}>{children}</main>
    </div>
  );
}
