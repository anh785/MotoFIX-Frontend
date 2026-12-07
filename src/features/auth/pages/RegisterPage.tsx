import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Lock, Mail, Phone, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { BrandLogo, Button, Input, PasswordInput } from '@/components/ui';
import { analytics } from '@/services/analytics';
import { registerApi } from '../api/authApi';
import { registerSchema, type RegisterFormValues } from '../schemas/registerSchema';
import styles from './AuthPages.module.css';

export function RegisterPage() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await registerApi({
        fullName: values.fullName.trim(),
        email: normalizedEmail,
        phone: values.phone.trim(),
        password: values.password,
      });
      analytics.trackSignUp({ method: 'email' });

      toast.success('Đăng ký tài khoản thành công. Vui lòng đăng nhập.');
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
          <Link to="/login" className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>Quay lại đăng nhập</span>
          </Link>
          <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
          <h1 className={styles.title}>Đăng ký tài khoản</h1>
          <p className={styles.subtitle}>
            Tạo tài khoản khách hàng MotoFix để sử dụng dịch vụ cứu hộ xe máy.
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
            label="Họ và tên"
            type="text"
            autoComplete="name"
            placeholder="Nguyễn Văn A"
            required
            leftIcon={<User size={17} />}
            error={errors.fullName?.message}
            disabled={isSubmitting}
            {...register('fullName')}
          />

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
            label="Số điện thoại"
            type="tel"
            autoComplete="tel"
            placeholder="0901234567"
            required
            leftIcon={<Phone size={17} />}
            error={errors.phone?.message}
            disabled={isSubmitting}
            {...register('phone')}
          />

          <PasswordInput
            label="Mật khẩu"
            autoComplete="new-password"
            placeholder="Tối thiểu 8 ký tự"
            required
            leftIcon={<Lock size={17} />}
            hint="Từ 8 đến 100 ký tự"
            error={errors.password?.message}
            disabled={isSubmitting}
            {...register('password')}
          />

          <PasswordInput
            label="Xác nhận mật khẩu"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu"
            required
            leftIcon={<Lock size={17} />}
            error={errors.confirmPassword?.message}
            disabled={isSubmitting}
            {...register('confirmPassword')}
          />

          <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
            {isSubmitting ? 'Đang đăng ký...' : 'Đăng ký tài khoản'}
          </Button>
        </form>

        <p className={styles.footerNote}>
          Đã có tài khoản?{' '}
          <Link to="/login" className={styles.link}>
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
