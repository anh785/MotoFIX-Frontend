import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Lock, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { BrandLogo, Button, Input, PasswordInput } from '@/components/ui';
import { analytics } from '@/services/analytics';
import { getDefaultRouteForUser, resolveActiveRole } from '@/utils/roles';
import { loginSchema, type LoginFormValues } from '../schemas/loginSchema';
import { performLogin } from '../services/sessionManager';
import styles from './AuthPages.module.css';

interface LocationState {
  from?: string;
  registeredEmail?: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: state?.registeredEmail ?? '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const result = await performLogin(values);
      analytics.trackLogin({
        method: 'email',
        userRole: resolveActiveRole(result.user) ?? 'CUSTOMER',
      });
      const defaultRoute = getDefaultRouteForUser(result.user);
      const requestedFrom = state?.from;

      const target =
        defaultRoute !== '/admin' && requestedFrom?.startsWith(defaultRoute)
          ? requestedFrom
          : defaultRoute;

      toast.success('Đăng nhập thành công');
      navigate(target, { replace: true });
    } catch (error) {
      const apiError = normalizeApiError(error);
      setServerError(apiError.message);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.header}>
          <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
          <h1 className={styles.title}>Đăng nhập tài khoản</h1>
          <p className={styles.subtitle}>Đăng nhập bằng tài khoản MotoFix của bạn để tiếp tục.</p>
        </div>

        {serverError && (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            leftIcon={<Mail size={17} />}
            error={errors.email?.message}
            disabled={isSubmitting}
            {...register('email')}
          />

          <PasswordInput
            label="Mật khẩu"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            required
            leftIcon={<Lock size={17} />}
            error={errors.password?.message}
            disabled={isSubmitting}
            {...register('password')}
          />

          <div className={styles.rowLinks}>
            <Link to="/forgot-password" className={styles.link}>
              Quên mật khẩu?
            </Link>
          </div>

          <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
            {isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>

        <p className={styles.footerNote}>
          Chưa có tài khoản MotoFix?{' '}
          <Link to="/register" className={styles.link}>
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
