import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { BrandLogo, Button, Input } from '@/components/ui';
import { forgotPasswordApi } from '../api/authApi';
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
} from '../schemas/forgotPasswordSchema';
import styles from './AuthPages.module.css';

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: (state as { email?: string } | null)?.email ?? '',
    },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await forgotPasswordApi({ email: normalizedEmail });
      toast.success('Nếu email đủ điều kiện, MotoFix sẽ gửi mã OTP.');
      navigate('/reset-password', {
        state: { email: normalizedEmail },
      });
    } catch (error) {
      const apiError = normalizeApiError(error);
      setServerError(apiError.message);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.header}>
          <Link to="/login" className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>Quay lại đăng nhập</span>
          </Link>
          <BrandLogo size="large" theme="customer" subtitle="KHÔI PHỤC MẬT KHẨU" />
          <h1 className={styles.title}>Quên mật khẩu</h1>
          <p className={styles.subtitle}>
            Nhập email tài khoản của bạn để yêu cầu mã đặt lại mật khẩu.
          </p>
        </div>

        {serverError && (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
          <Input
            label="Email tài khoản"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            required
            leftIcon={<Mail size={17} />}
            error={errors.email?.message}
            disabled={isSubmitting}
            {...register('email')}
          />

          <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
            {isSubmitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đặt lại mật khẩu'}
          </Button>
        </form>

        <p className={styles.footerNote}>
          Đã có mã đặt lại mật khẩu?{' '}
          <Link to="/reset-password" className={styles.link}>
            Nhập mã ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
