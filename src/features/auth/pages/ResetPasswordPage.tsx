import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Info, KeyRound, Lock, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { BrandLogo, Button, Input, PasswordInput } from '@/components/ui';
import { resetPasswordWithTokenApi } from '../api/authApi';
import {
  resetPasswordWithTokenSchema,
  type ResetPasswordWithTokenFormValues,
} from '../schemas/resetPasswordWithTokenSchema';
import styles from './AuthPages.module.css';

interface ResetLocationState {
  email?: string;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as ResetLocationState | null;
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordWithTokenFormValues>({
    resolver: zodResolver(resetPasswordWithTokenSchema),
    defaultValues: {
      email: state?.email ?? '',
      token: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ResetPasswordWithTokenFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await resetPasswordWithTokenApi({
        email: normalizedEmail,
        token: values.token.trim(),
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });

      toast.success('Đặt lại mật khẩu thành công. Tất cả phiên cũ đã được đăng xuất.');
      navigate('/login', {
        replace: true,
        state: { registeredEmail: normalizedEmail },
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
          <Link
            to="/forgot-password"
            state={{ email: watch('email') }}
            className={styles.backLink}
          >
            <ArrowLeft size={16} />
            <span>Yêu cầu gửi lại mã</span>
          </Link>
          <BrandLogo size="large" theme="customer" subtitle="ĐẶT LẠI MẬT KHẨU" />
          <h1 className={styles.title}>Đặt lại mật khẩu mới</h1>
          <p className={styles.subtitle}>
            Nhập mã OTP và mật khẩu mới. Sau 5 lần nhập sai, hãy yêu cầu mã mới.
          </p>
        </div>

        {state?.email && (
          <div className={styles.infoBanner} role="status">
            <Info size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>
              Nếu email <strong>{state.email}</strong> đủ điều kiện, bạn sẽ nhận được mã OTP có
              hiệu lực trong 15 phút. Nếu chưa nhận được mã, hãy kiểm tra thư rác và chờ ít nhất
              60 giây trước khi yêu cầu gửi lại. Mỗi email được gửi tối đa 5 mã trong một giờ.
            </span>
          </div>
        )}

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

          <Input
            label="Mã đặt lại mật khẩu"
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            placeholder="Nhập mã OTP gồm 6 chữ số"
            required
            leftIcon={<KeyRound size={17} />}
            error={errors.token?.message}
            disabled={isSubmitting}
            {...register('token')}
          />

          <PasswordInput
            label="Mật khẩu mới"
            autoComplete="new-password"
            placeholder="Tối thiểu 8 ký tự"
            required
            leftIcon={<Lock size={17} />}
            hint="Từ 8 đến 100 ký tự, không trùng mật khẩu hiện tại"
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
            {isSubmitting ? 'Đang đặt lại mật khẩu...' : 'Xác nhận đặt lại mật khẩu'}
          </Button>
        </form>

        <p className={styles.footerNote}>
          Nhớ mật khẩu rồi?{' '}
          <Link to="/login" className={styles.link}>
            Quay lại đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
