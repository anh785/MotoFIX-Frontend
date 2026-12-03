import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Lock } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Button, Card, PasswordInput } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import {
  changePasswordSchema,
  type ChangePasswordFormValues,
} from '../schemas/changePasswordSchema';
import { performChangePassword } from '../services/sessionManager';
import styles from './AccountPage.module.css';

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const [serverError, setServerError] = useState<string | null>(null);

  const activeRole = resolveActiveRole(user);
  const accountPath =
    activeRole === 'ADMIN'
      ? '/admin/account'
      : activeRole === 'PROVIDER'
        ? '/provider/account'
        : '/customer/account';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ChangePasswordFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      await performChangePassword(values);
      toast.success('Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.');
      navigate('/login', { replace: true });
    } catch (error) {
      const apiError = normalizeApiError(error);
      setServerError(apiError.message);
    }
  };

  return (
    <div className={styles.formWrap}>
      <Card padding="lg">
        <div className={styles.formHeader}>
          <Link to={accountPath} className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>Quay lại tài khoản</span>
          </Link>
          <h2 className={styles.sectionTitle}>Đổi mật khẩu</h2>
          <p className={styles.menuDesc}>
            Sau khi đổi mật khẩu thành công, toàn bộ phiên đăng nhập hiện tại sẽ được đăng xuất để
            bảo mật tài khoản.
          </p>
        </div>

        {serverError && (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
          <PasswordInput
            label="Mật khẩu hiện tại"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu hiện tại"
            required
            leftIcon={<Lock size={17} />}
            error={errors.currentPassword?.message}
            disabled={isSubmitting}
            {...register('currentPassword')}
          />

          <PasswordInput
            label="Mật khẩu mới"
            autoComplete="new-password"
            placeholder="Tối thiểu 6 ký tự"
            required
            leftIcon={<Lock size={17} />}
            hint="Từ 6 đến 100 ký tự, không trùng với mật khẩu hiện tại"
            error={errors.newPassword?.message}
            disabled={isSubmitting}
            {...register('newPassword')}
          />

          <PasswordInput
            label="Xác nhận mật khẩu mới"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu mới"
            required
            leftIcon={<Lock size={17} />}
            error={errors.confirmPassword?.message}
            disabled={isSubmitting}
            {...register('confirmPassword')}
          />

          <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
            {isSubmitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
