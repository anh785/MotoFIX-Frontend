import { useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import styles from './StatusPage.module.css';

export function NotFoundPage() {
  const navigate = useNavigate();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  const fallbackPath =
    status === 'authenticated' ? getDefaultRouteForRole(resolveActiveRole(user)) : '/login';

  return (
    <main className={styles.page}>
      <Card padding="lg" className={styles.card}>
        <span className={styles.code}>404</span>
        <h1 className={styles.title}>Không tìm thấy trang</h1>
        <p className={styles.desc}>Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.</p>
        <div className={styles.actions}>
          <Button onClick={() => navigate(fallbackPath, { replace: true })}>
            Quay về trang chính
          </Button>
        </div>
      </Card>
    </main>
  );
}
