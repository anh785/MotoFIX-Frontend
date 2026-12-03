import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Camera, Check, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import { Avatar, Button, Card, ErrorState, Input, Select, Skeleton } from '@/components/ui';
import {
  useCurrentUserProfile,
  useUpdateUserProfile,
} from '@/features/auth/hooks/useCurrentUserProfile';
import { uploadMediaApi, validateAvatarFile } from '@/features/media/api/mediaApi';
import { useAuthStore } from '@/stores/authStore';
import type { Gender } from '@/types/auth';
import { resolveActiveRole } from '@/utils/roles';
import { profileSchema, type ProfileFormValues } from '../schemas/profileSchema';
import styles from './ProfilePage.module.css';

const GENDER_OPTIONS = [
  { value: '', label: 'Chưa chọn' },
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
];

export function ProfilePage() {
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile, isLoading, isError, error, refetch } = useCurrentUserProfile();
  const updateProfileMutation = useUpdateUserProfile();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const activeRole = resolveActiveRole(profile ?? sessionUser);
  const accountPath =
    activeRole === 'ADMIN'
      ? '/admin/account'
      : activeRole === 'PROVIDER'
        ? '/provider/account'
        : '/customer/account';

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      gender: '',
    },
  });

  useEffect(() => {
    if (!profile) return;
    // Preserve unsaved user edits during background query refetches
    if (hydratedUserIdRef.current !== profile.id || !isDirty) {
      hydratedUserIdRef.current = profile.id;
      reset({
        fullName: profile.fullName ?? '',
        phone: profile.phone ?? '',
        gender: profile.gender ?? '',
      });
    }
  }, [profile, isDirty, reset]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearPendingAvatar = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPendingFile(null);
    setPreviewUrl(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const validationMessage = validateAvatarFile(file);
    if (validationMessage) {
      setFileError(validationMessage);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setFileError(null);
    setPendingFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const onSubmit = async (values: ProfileFormValues) => {
    if (saving || updateProfileMutation.isPending) return;
    setSaving(true);
    setServerError(null);
    setFileError(null);

    try {
      let nextAvatarUrl = profile?.avatarUrl ?? undefined;

      if (pendingFile) {
        const uploaded = await uploadMediaApi([pendingFile]);
        const firstImage = uploaded.find((item) => item.type === 'IMAGE' && item.url);
        if (!firstImage) {
          throw new Error('Không nhận được đường dẫn ảnh hợp lệ từ máy chủ.');
        }
        nextAvatarUrl = firstImage.url;
      }

      const updated = await updateProfileMutation.mutateAsync({
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        gender: (values.gender || undefined) as Gender | undefined,
        ...(nextAvatarUrl ? { avatarUrl: nextAvatarUrl } : {}),
      });

      reset({
        fullName: updated.fullName ?? '',
        phone: updated.phone ?? '',
        gender: updated.gender ?? '',
      });
      clearPendingAvatar();
      toast.success('Đã cập nhật thông tin cá nhân');
    } catch (err) {
      const apiError = normalizeApiError(err);
      setServerError(apiError.message);
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className={styles.wrap}>
        <Card padding="lg">
          <div className={styles.skeletonStack}>
            <Skeleton height={56} width={56} borderRadius="9999px" />
            <Skeleton height={20} width="50%" />
            <Skeleton height={44} width="100%" />
            <Skeleton height={44} width="100%" />
          </div>
        </Card>
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className={styles.wrap}>
        <Card padding="lg">
          <ErrorState
            title="Không thể tải thông tin cá nhân"
            description={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        </Card>
      </div>
    );
  }

  const displayedAvatar = previewUrl ?? profile.avatarUrl;
  const isBusy = saving || updateProfileMutation.isPending;

  return (
    <div className={styles.wrap}>
      <Link to={accountPath} className={styles.backLink}>
        <ArrowLeft size={16} />
        <span>Quay lại tài khoản</span>
      </Link>

      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Thông tin cá nhân</h2>
        <p className={styles.pageSubtitle}>Cập nhật họ tên, số điện thoại và ảnh đại diện.</p>
      </div>

      <Card padding="lg">
        <div className={styles.avatarSection}>
          <Avatar name={profile.fullName} src={displayedAvatar} size="lg" />
          <div className={styles.avatarActions}>
            <strong className={styles.avatarName}>{profile.fullName}</strong>
            <span className={styles.avatarHint}>
              Hỗ trợ ảnh JPG, JPEG, PNG hoặc WebP, dung lượng tối đa 5 MB.
            </span>
            <div className={styles.avatarButtons}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className={styles.fileInput}
                onChange={handleFileChange}
                aria-label="Chọn ảnh đại diện"
              />
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Camera size={14} />}
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                Chọn ảnh đại diện
              </Button>
              {pendingFile && (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Trash2 size={14} />}
                  disabled={isBusy}
                  onClick={clearPendingAvatar}
                >
                  Hủy ảnh mới
                </Button>
              )}
            </div>
            {fileError && (
              <p className={styles.fileError} role="alert">
                {fileError}
              </p>
            )}
          </div>
        </div>

        {serverError && (
          <div className={styles.alert} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className={styles.grid}>
            <Input
              label="Họ và tên"
              type="text"
              required
              error={errors.fullName?.message}
              disabled={isBusy}
              {...register('fullName')}
            />

            <Input
              label="Số điện thoại"
              type="tel"
              required
              error={errors.phone?.message}
              disabled={isBusy}
              {...register('phone')}
            />

            <Input
              label="Email"
              type="email"
              value={profile.email}
              disabled
              hint="Email là định danh tài khoản và không thể thay đổi."
            />

            <Select
              label="Giới tính"
              options={GENDER_OPTIONS}
              disabled={isBusy}
              error={errors.gender?.message}
              {...register('gender')}
            />
          </div>

          <div className={styles.submitRow}>
            <Button type="submit" leftIcon={<Check size={16} />} loading={isBusy}>
              {isBusy ? 'Đang lưu...' : 'Lưu thông tin'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
