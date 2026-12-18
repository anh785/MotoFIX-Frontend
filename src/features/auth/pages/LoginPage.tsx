import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Info, Lock, Mail, Phone, User } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { BrandLogo, Button, Input, PasswordInput } from '@/components/ui';
import { analytics } from '@/services/analytics';
import type { AuthUser, GoogleProfilePreview } from '@/types/auth';
import { getDefaultRouteForUser, resolveActiveRole } from '@/utils/roles';
import {
  googleLinkSchema,
  googleRegisterSchema,
  type GoogleLinkFormValues,
  type GoogleRegisterFormValues,
} from '../schemas/googleRegisterSchema';
import { loginSchema, type LoginFormValues } from '../schemas/loginSchema';
import { getGoogleWebClientId, loadGoogleIdentityScript } from '../services/googleIdentity';
import {
  performGoogleCompleteRegistration,
  performGoogleLinkAccount,
  performGoogleLogin,
  performLogin,
} from '../services/sessionManager';
import styles from './AuthPages.module.css';

interface LocationState {
  from?: string;
  registeredEmail?: string;
}

type GooglePendingStep =
  | { kind: 'NONE' }
  | { kind: 'REGISTER'; idToken: string; profile: GoogleProfilePreview }
  | { kind: 'LINK'; idToken: string; profile: GoogleProfilePreview; message: string };

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const [serverError, setServerError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [pendingStep, setPendingStep] = useState<GooglePendingStep>({ kind: 'NONE' });
  const gisContainerRef = useRef<HTMLDivElement | null>(null);

  const googleClientId = getGoogleWebClientId();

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

  const googleRegisterForm = useForm<GoogleRegisterFormValues>({
    resolver: zodResolver(googleRegisterSchema),
    defaultValues: {
      fullName: '',
      phone: '',
    },
  });

  const googleLinkForm = useForm<GoogleLinkFormValues>({
    resolver: zodResolver(googleLinkSchema),
    defaultValues: {
      password: '',
    },
  });

  const navigateAfterLogin = useCallback(
    (user: AuthUser, method: 'email' | 'google') => {
      analytics.trackLogin({
        method,
        userRole: resolveActiveRole(user) ?? 'CUSTOMER',
      });
      const defaultRoute = getDefaultRouteForUser(user);
      const requestedFrom = state?.from;
      const target =
        defaultRoute !== '/admin' && requestedFrom?.startsWith(defaultRoute)
          ? requestedFrom
          : defaultRoute;

      toast.success('Đăng nhập thành công');
      navigate(target, { replace: true });
    },
    [navigate, state?.from],
  );

  const handleGoogleIdToken = useCallback(
    async (idToken: string) => {
      setServerError(null);
      setGoogleLoading(true);
      try {
        const result = await performGoogleLogin(idToken);
        if (result.status === 'AUTHENTICATED' && result.user) {
          navigateAfterLogin(result.user, 'google');
          return;
        }
        if (result.status === 'REGISTRATION_REQUIRED' && result.googleProfile) {
          googleRegisterForm.reset({
            fullName: result.googleProfile.fullName ?? '',
            phone: '',
          });
          setPendingStep({
            kind: 'REGISTER',
            idToken,
            profile: result.googleProfile,
          });
          return;
        }
        if (result.status === 'LINK_REQUIRED' && result.googleProfile) {
          googleLinkForm.reset({ password: '' });
          setPendingStep({
            kind: 'LINK',
            idToken,
            profile: result.googleProfile,
            message:
              result.message ||
              'Email đã tồn tại trong hệ thống. Vui lòng nhập mật khẩu hiện tại để liên kết tài khoản Google.',
          });
        }
      } catch (error) {
        setServerError(normalizeApiError(error).message);
      } finally {
        setGoogleLoading(false);
      }
    },
    [googleLinkForm, googleRegisterForm, navigateAfterLogin],
  );

  useEffect(() => {
    if (!googleClientId || pendingStep.kind !== 'NONE') return;
    let cancelled = false;

    void loadGoogleIdentityScript()
      .then((gis) => {
        if (cancelled) return;
        gis.accounts.id.initialize({
          client_id: googleClientId,
          ux_mode: 'popup',
          callback: (response) => {
            if (response.credential) {
              void handleGoogleIdToken(response.credential);
            } else {
              setServerError('Không nhận được mã xác thực từ Google.');
            }
          },
        });
        if (gisContainerRef.current) {
          gisContainerRef.current.innerHTML = '';
          gis.accounts.id.renderButton(gisContainerRef.current, {
            theme: 'outline',
            size: 'large',
            text: 'continue_with',
            shape: 'rectangular',
            width: 360,
            locale: 'vi',
          });
          setGisReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGisReady(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [googleClientId, handleGoogleIdToken, pendingStep.kind]);

  const onSubmit = async (values: LoginFormValues) => {
    if (isSubmitting || googleLoading) return;
    setServerError(null);

    try {
      const result = await performLogin(values);
      navigateAfterLogin(result.user, 'email');
    } catch (error) {
      const apiError = normalizeApiError(error);
      setServerError(apiError.message);
    }
  };

  const onCompleteGoogleRegister = async (values: GoogleRegisterFormValues) => {
    if (pendingStep.kind !== 'REGISTER') return;
    setServerError(null);
    try {
      const result = await performGoogleCompleteRegistration({
        idToken: pendingStep.idToken,
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        avatarUrl: pendingStep.profile.avatarUrl,
      });
      navigateAfterLogin(result.user, 'google');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const onConfirmGoogleLink = async (values: GoogleLinkFormValues) => {
    if (pendingStep.kind !== 'LINK') return;
    setServerError(null);
    try {
      const result = await performGoogleLinkAccount({
        idToken: pendingStep.idToken,
        password: values.password,
      });
      navigateAfterLogin(result.user, 'google');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const handleFallbackGoogleClick = async () => {
    if (!googleClientId) {
      setServerError('Đăng nhập bằng Google chưa được cấu hình (thiếu VITE_GOOGLE_CLIENT_ID).');
      return;
    }
    setServerError(null);
    try {
      const gis = await loadGoogleIdentityScript();
      gis.accounts.id.prompt();
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Không thể mở đăng nhập Google.');
    }
  };

  if (pendingStep.kind === 'REGISTER') {
    const busy = googleRegisterForm.formState.isSubmitting;
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.header}>
            <button
              type="button"
              className={styles.backLink}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              onClick={() => {
                setServerError(null);
                setPendingStep({ kind: 'NONE' });
              }}
            >
              <ArrowLeft size={16} />
              Quay lại đăng nhập
            </button>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <h1 className={styles.title}>Hoàn tất đăng ký Google</h1>
            <p className={styles.subtitle}>
              Kiểm tra thông tin từ Google và nhập số điện thoại liên hệ cứu hộ.
            </p>
          </div>

          <div className={styles.googleProfileBox}>
            {pendingStep.profile.avatarUrl ? (
              <img
                src={pendingStep.profile.avatarUrl}
                alt={pendingStep.profile.fullName ?? 'Google Avatar'}
                className={styles.googleAvatar}
              />
            ) : (
              <div className={styles.googleAvatarFallback}>
                {(pendingStep.profile.fullName?.[0] || pendingStep.profile.email[0] || 'G').toUpperCase()}
              </div>
            )}
            <div className={styles.googleProfileMeta}>
              <div className={styles.googleProfileName}>
                {pendingStep.profile.fullName || 'Tài khoản Google'}
              </div>
              <div className={styles.googleProfileEmail}>{pendingStep.profile.email}</div>
            </div>
          </div>

          {serverError && (
            <div className={styles.alert} role="alert">
              <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <form
            className={styles.form}
            onSubmit={googleRegisterForm.handleSubmit(onCompleteGoogleRegister)}
            noValidate
          >
            <Input
              label="Email Google"
              type="email"
              value={pendingStep.profile.email}
              readOnly
              disabled
              leftIcon={<Mail size={17} />}
            />

            <Input
              label="Họ và tên"
              placeholder="Nguyễn Văn A"
              required
              leftIcon={<User size={17} />}
              error={googleRegisterForm.formState.errors.fullName?.message}
              disabled={busy}
              {...googleRegisterForm.register('fullName')}
            />

            <Input
              label="Số điện thoại"
              type="tel"
              placeholder="0901234567"
              required
              leftIcon={<Phone size={17} />}
              error={googleRegisterForm.formState.errors.phone?.message}
              disabled={busy}
              {...googleRegisterForm.register('phone')}
            />

            <Button type="submit" size="lg" fullWidth loading={busy}>
              {busy ? 'Đang tạo tài khoản...' : 'Hoàn tất đăng ký'}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  if (pendingStep.kind === 'LINK') {
    const busy = googleLinkForm.formState.isSubmitting;
    return (
      <div className={styles.page}>
        <div className={styles.card}>
          <div className={styles.header}>
            <button
              type="button"
              className={styles.backLink}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}
              onClick={() => {
                setServerError(null);
                setPendingStep({ kind: 'NONE' });
              }}
            >
              <ArrowLeft size={16} />
              Quay lại đăng nhập
            </button>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <h1 className={styles.title}>Liên kết tài khoản Google</h1>
            <p className={styles.subtitle}>
              Xác thực mật khẩu tài khoản MotoFix hiện tại để liên kết với Google.
            </p>
          </div>

          <div className={styles.infoBanner}>
            <Info size={18} className={styles.alertIcon} aria-hidden="true" />
            <span>{pendingStep.message}</span>
          </div>

          {serverError && (
            <div className={styles.alert} role="alert">
              <AlertCircle size={18} className={styles.alertIcon} aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          <form
            className={styles.form}
            onSubmit={googleLinkForm.handleSubmit(onConfirmGoogleLink)}
            noValidate
          >
            <Input
              label="Email"
              type="email"
              value={pendingStep.profile.email}
              readOnly
              disabled
              leftIcon={<Mail size={17} />}
            />

            <PasswordInput
              label="Mật khẩu hiện tại"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu MotoFix hiện tại"
              required
              leftIcon={<Lock size={17} />}
              error={googleLinkForm.formState.errors.password?.message}
              disabled={busy}
              {...googleLinkForm.register('password')}
            />

            <Button type="submit" size="lg" fullWidth loading={busy}>
              {busy ? 'Đang xác thực...' : 'Xác nhận liên kết & Đăng nhập'}
            </Button>
          </form>
        </div>
      </div>
    );
  }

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
            disabled={isSubmitting || googleLoading}
            {...register('email')}
          />

          <PasswordInput
            label="Mật khẩu"
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            required
            leftIcon={<Lock size={17} />}
            error={errors.password?.message}
            disabled={isSubmitting || googleLoading}
            {...register('password')}
          />

          <div className={styles.rowLinks}>
            <Link to="/forgot-password" className={styles.link}>
              Quên mật khẩu?
            </Link>
          </div>

          <Button type="submit" size="lg" fullWidth loading={isSubmitting} disabled={googleLoading}>
            {isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>

        <div className={styles.dividerRow}>
          <span className={styles.dividerLine} />
          <span>Hoặc</span>
          <span className={styles.dividerLine} />
        </div>

        <div className={styles.googleButtonWrap}>
          {googleClientId ? <div ref={gisContainerRef} className={styles.googleGsiSlot} /> : null}
          {!gisReady && (
            <button
              type="button"
              className={styles.googleFallbackBtn}
              disabled={isSubmitting || googleLoading}
              onClick={() => {
                void handleFallbackGoogleClick();
              }}
            >
              <span>{googleLoading ? 'Đang xác thực Google...' : 'Tiếp tục với Google'}</span>
            </button>
          )}
        </div>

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
