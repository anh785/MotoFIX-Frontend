import { Navigate } from 'react-router-dom';
import { PageLoading } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';

export function RootRedirect() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  if (status === 'bootstrapping') {
    return <PageLoading message="Đang kiểm tra phiên đăng nhập..." />;
  }

  if (status === 'authenticated' && user) {
    const role = resolveActiveRole(user);
    return <Navigate to={getDefaultRouteForRole(role)} replace />;
  }

  return <Navigate to="/login" replace />;
}
