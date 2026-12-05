import type { AuthUser, UserRole } from '@/types/auth';

const ROLE_PRIORITY: UserRole[] = ['ADMIN', 'PROVIDER', 'CUSTOMER'];

export function normalizeRoleName(role?: string | null): UserRole | null {
  if (!role) return null;
  const upper = role.trim().toUpperCase();
  if (upper === 'USER' || upper === 'CUSTOMER') return 'CUSTOMER';
  if (upper === 'PROVIDER') return 'PROVIDER';
  if (upper === 'ADMIN') return 'ADMIN';
  return null;
}

export function hasAdminRole(user: Pick<AuthUser, 'roles'> | null): boolean {
  return user?.roles?.some((role) => normalizeRoleName(role) === 'ADMIN') ?? false;
}

export function extractUserRoles(user: Pick<AuthUser, 'roles' | 'currentRole'> | null): UserRole[] {
  if (!user) return [];
  const normalized = new Set<UserRole>();

  for (const role of user.roles ?? []) {
    const parsed = normalizeRoleName(role);
    if (parsed) normalized.add(parsed);
  }

  const current = normalizeRoleName(user.currentRole);
  if (current && current !== 'ADMIN') normalized.add(current);

  return Array.from(normalized);
}

export function resolveActiveRole(
  user: Pick<AuthUser, 'roles' | 'currentRole'> | null,
): UserRole | null {
  if (!user) return null;
  const roles = extractUserRoles(user);

  // Preserve the existing workspace role when a Customer/Provider role is active.
  if (roles.includes('ADMIN') && normalizeRoleName(user.currentRole) !== 'PROVIDER') {
    if (
      !user.currentRole ||
      normalizeRoleName(user.currentRole) === 'ADMIN' ||
      !roles.includes('CUSTOMER')
    ) {
      return 'ADMIN';
    }
  }

  const current = normalizeRoleName(user.currentRole);
  if (current && roles.includes(current)) {
    return current;
  }

  for (const candidate of ROLE_PRIORITY) {
    if (roles.includes(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function hasRoleAccess(
  user: Pick<AuthUser, 'roles' | 'currentRole'> | null,
  allowedRoles: UserRole[],
): boolean {
  if (!user) return false;
  const active = resolveActiveRole(user);
  if (active && allowedRoles.includes(active)) {
    return true;
  }
  return allowedRoles.includes('ADMIN') && hasAdminRole(user);
}

export function getDefaultRouteForUser(user: Pick<AuthUser, 'roles' | 'currentRole'> | null): string {
  return getDefaultRouteForRole(hasAdminRole(user) ? 'ADMIN' : resolveActiveRole(user));
}

export function getDefaultRouteForRole(role: UserRole | null): string {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'PROVIDER':
      return '/provider';
    case 'CUSTOMER':
      return '/customer';
    default:
      return '/login';
  }
}

export function getThemeForRole(role: UserRole | null): 'customer' | 'provider' | 'admin' {
  switch (role) {
    case 'ADMIN':
      return 'admin';
    case 'PROVIDER':
      return 'provider';
    default:
      return 'customer';
  }
}

export function getRoleLabel(role: UserRole | null): string {
  switch (role) {
    case 'ADMIN':
      return 'Quản trị viên';
    case 'PROVIDER':
      return 'Đối tác thợ sửa xe';
    case 'CUSTOMER':
      return 'Khách hàng';
    default:
      return 'Người dùng';
  }
}
