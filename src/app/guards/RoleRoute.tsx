import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import type { UserRole } from '@/types/auth';
import { getDefaultRouteForRole, hasRoleAccess } from '@/utils/roles';

export interface RoleRouteProps {
  allowedRoles: UserRole[];
}

export function RoleRoute({ allowedRoles }: RoleRouteProps) {
  const user = useAuthStore((state) => state.user);
  const pendingRoleRedirect = useAuthStore((state) => state.pendingRoleRedirect);

  if (!hasRoleAccess(user, allowedRoles)) {
    if (pendingRoleRedirect) {
      return <Navigate to={getDefaultRouteForRole(pendingRoleRedirect)} replace />;
    }
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}
