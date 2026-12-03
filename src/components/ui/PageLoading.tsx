import { cn } from '@/utils/cn';
import { Spinner } from './Spinner';
import styles from './PageLoading.module.css';

export interface PageLoadingProps {
  message?: string;
  fullScreen?: boolean;
}

export function PageLoading({
  message = 'Đang xác minh phiên làm việc...',
  fullScreen = true,
}: PageLoadingProps) {
  return (
    <div className={cn(styles.pageLoading, !fullScreen && styles.inline)} aria-live="polite">
      <Spinner size="lg" label={message} />
      <p className={styles.message}>{message}</p>
    </div>
  );
}
