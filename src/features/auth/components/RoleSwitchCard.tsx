import { useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Button } from '@/components/ui';
import type { SwitchableRole } from '@/types/auth';
import { extractUserRoles, getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import { useAuthStore } from '@/stores/authStore';
import { performSwitchRole } from '../services/sessionManager';
import styles from './RoleSwitchCard.module.css';

export interface RoleSwitchCardProps {
  rolesOverride?: string[];
  currentRoleOverride?: string | null;
}

export function RoleSwitchCard({ rolesOverride, currentRoleOverride }: RoleSwitchCardProps) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const effectiveRoles = rolesOverride ?? user?.roles ?? [];
  const effectiveCurrentRole = currentRoleOverride ?? user?.currentRole ?? null;
  const activeRole = resolveActiveRole({
    roles: effectiveRoles,
    currentRole: effectiveCurrentRole,
  });

  if (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER') {
    return null;
  }

  const normalizedRoles = extractUserRoles({
    roles: effectiveRoles,
    currentRole: effectiveCurrentRole,
  });
  const canSwitchToProvider = normalizedRoles.includes('PROVIDER');
  const targetRole: SwitchableRole = activeRole === 'CUSTOMER' ? 'PROVIDER' : 'CUSTOMER';
  const eligible = activeRole === 'PROVIDER' || canSwitchToProvider;

  const handleSwitch = async () => {
    if (switching || !eligible) return;
    setSwitching(true);
    setSwitchError(null);

    try {
      await performSwitchRole(targetRole);
      toast.success(
        targetRole === 'PROVIDER'
          ? 'Đã chuyển sang không gian Thợ sửa xe'
          : 'Đã chuyển sang không gian Khách hàng',
      );
      navigate(getDefaultRouteForRole(targetRole), { replace: true });
    } catch (error) {
      const apiError = normalizeApiError(error);
      setSwitchError(apiError.message);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div>
      <div className={styles.box}>
        <span className={styles.icon} aria-hidden="true">
          <RefreshCw size={22} />
        </span>

        <div className={styles.copy}>
          <strong className={styles.title}>
            {activeRole === 'CUSTOMER' ? 'Chế độ Khách hàng' : 'Chế độ Đối tác Thợ sửa xe'}
          </strong>
          <span className={styles.desc}>
            {activeRole === 'CUSTOMER'
              ? eligible
                ? 'Chuyển sang giao diện Đối tác Thợ để nhận yêu cầu cứu hộ.'
                : 'Tài khoản của bạn hiện chỉ có vai trò Khách hàng.'
              : 'Chuyển về giao diện Khách hàng khi bạn cần đặt cứu hộ.'}
          </span>
        </div>

        {eligible && (
          <Button
            variant="secondary"
            size="sm"
            loading={switching}
            className={styles.actionBtn}
            onClick={handleSwitch}
          >
            <span>{targetRole === 'PROVIDER' ? 'Sang chế độ Thợ' : 'Sang Khách hàng'}</span>
            {!switching && <ArrowRight size={14} />}
          </Button>
        )}
      </div>

      {switchError && (
        <div className={styles.errorBox} role="alert">
          {switchError}
        </div>
      )}
    </div>
  );
}
