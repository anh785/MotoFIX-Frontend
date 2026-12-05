import { Navigate, Outlet } from 'react-router-dom';
import { PageLoading } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForUser } from '@/utils/roles';

export function GuestRoute() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  if (status === 'bootstrapping') {
    return <PageLoading message="Đang kiểm tra phiên đăng nhập..." />;
  }

  if (status === 'authenticated' && user) {
    return <Navigate to={getDefaultRouteForUser(user)} replace />;
  }

  return <Outlet />;
}
