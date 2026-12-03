import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import styles from './StatusPage.module.css';

export function ForbiddenPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const homePath = getDefaultRouteForRole(resolveActiveRole(user));

  return (
    <main className={styles.page}>
      <Card padding="lg" className={styles.card}>
        <span className={styles.code}>403</span>
        <h1 className={styles.title}>Không có quyền truy cập</h1>
        <p className={styles.desc}>
          Tài khoản hoặc vai trò hiện tại của bạn không được phép truy cập khu vực này.
        </p>
        <div className={styles.actions}>
          <Button onClick={() => navigate(homePath, { replace: true })}>
            Về trang chính của tôi
          </Button>
        </div>
      </Card>
    </main>
  );
}
