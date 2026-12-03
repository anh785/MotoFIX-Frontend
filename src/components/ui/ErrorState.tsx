import { AlertTriangle } from 'lucide-react';
import { cn } from '@/utils/cn';
import { Button } from './Button';
import styles from './StateBox.module.css';

export interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = 'Đã có lỗi xảy ra',
  description = 'Không thể tải dữ liệu lúc này. Vui lòng thử lại.',
  onRetry,
  retryLabel = 'Thử lại',
}: ErrorStateProps) {
  return (
    <div className={styles.state} role="alert">
      <div className={cn(styles.iconBox, styles.errorIconBox)} aria-hidden="true">
        <AlertTriangle size={26} />
      </div>
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.description}>{description}</p>
      {onRetry && (
        <div className={styles.action}>
          <Button variant="secondary" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
