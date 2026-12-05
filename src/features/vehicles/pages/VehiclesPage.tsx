import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, Bike, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeApiError } from '@/api/errorHandler';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
} from '@/components/ui';
import { cn } from '@/utils/cn';
import type { Vehicle } from '@/types/vehicle';
import {
  useCreateVehicle,
  useDeleteVehicle,
  useUpdateVehicle,
  useVehicles,
} from '../hooks/useVehicles';
import { vehicleSchema, type VehicleFormValues } from '../schemas/vehicleSchema';
import styles from './VehiclesPage.module.css';

export function VehiclesPage() {
  const { data: vehicles = [], isLoading, isError, error, refetch } = useVehicles();
  const createMutation = useCreateVehicle();
  const updateMutation = useUpdateVehicle();
  const deleteMutation = useDeleteVehicle();

  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      brand: '',
      model: '',
      licensePlate: '',
    },
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const startEdit = (vehicle: Vehicle) => {
    setFormError(null);
    setEditingVehicle(vehicle);
    reset({
      brand: vehicle.brand,
      model: vehicle.model,
      licensePlate: vehicle.licensePlate ?? '',
    });
  };

  const cancelEdit = () => {
    setFormError(null);
    setEditingVehicle(null);
    reset({
      brand: '',
      model: '',
      licensePlate: '',
    });
  };

  const onSubmit = async (values: VehicleFormValues) => {
    if (isSubmitting) return;
    setFormError(null);

    const brand = values.brand.trim();
    const model = values.model.trim();
    const licensePlate = values.licensePlate.trim();

    try {
      if (editingVehicle) {
        await updateMutation.mutateAsync({
          id: editingVehicle.id,
          payload: {
            brand,
            model,
            // Send empty string to explicitly clear existing license plate to null on Backend
            licensePlate,
          },
        });
        toast.success('Đã cập nhật thông tin xe');
        cancelEdit();
      } else {
        await createMutation.mutateAsync({
          brand,
          model,
          licensePlate: licensePlate || null,
        });
        toast.success('Đã thêm xe mới');
        reset({ brand: '', model: '', licensePlate: '' });
      }
    } catch (err) {
      setFormError(normalizeApiError(err).message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingVehicle || deleteMutation.isPending) return;
    try {
      await deleteMutation.mutateAsync(deletingVehicle.id);
      if (editingVehicle?.id === deletingVehicle.id) {
        cancelEdit();
      }
      setDeletingVehicle(null);
      toast.success('Đã xóa phương tiện');
    } catch (err) {
      setDeletingVehicle(null);
      const apiErr = normalizeApiError(err);
      toast.error(apiErr.message, { id: `vehicle-del-err-${apiErr.status}` });
    }
  };

  return (
    <div className={styles.container}>
      <Link to="/customer/account" className={styles.backLink}>
        <ArrowLeft size={16} />
        <span>Quay lại tài khoản</span>
      </Link>

      <div className={styles.pageHead}>
        <h2 className={styles.pageTitle}>Xe của tôi</h2>
        <p className={styles.pageSubtitle}>
          Lưu sẵn xe máy để điền nhanh khi cần tạo yêu cầu cứu hộ.
        </p>
      </div>

      <div className={styles.layout}>
        <Card padding="md">
          {isLoading ? (
            <div className={styles.skeletonStack}>
              <Skeleton height={72} width="100%" />
              <Skeleton height={72} width="100%" />
            </div>
          ) : isError ? (
            <ErrorState
              title="Không thể tải danh sách xe"
              description={normalizeApiError(error).message}
              onRetry={() => void refetch()}
            />
          ) : vehicles.length === 0 ? (
            <EmptyState
              icon={<Bike size={26} />}
              title="Bạn chưa lưu xe nào"
              description="Thêm thông tin xe máy của bạn để điền nhanh khi cần đặt cứu hộ."
            />
          ) : (
            <div className={styles.listCol}>
              {vehicles.map((vehicle) => (
                <div
                  key={vehicle.id}
                  className={cn(
                    styles.vehicleRow,
                    editingVehicle?.id === vehicle.id && styles.vehicleRowEditing,
                  )}
                >
                  <div className={styles.vehicleIcon} aria-hidden="true">
                    <Bike size={20} />
                  </div>
                  <div className={styles.vehicleMeta}>
                    <h3 className={styles.vehicleTitle}>
                      {vehicle.brand} {vehicle.model}
                    </h3>
                    <p className={styles.vehiclePlate}>
                      Biển số: {vehicle.licensePlate || 'Chưa cập nhật'}
                    </p>
                  </div>
                  <div className={styles.vehicleActions}>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Sửa xe ${vehicle.brand} ${vehicle.model}`}
                      onClick={() => startEdit(vehicle)}
                    >
                      <Pencil size={15} />
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      aria-label={`Xóa xe ${vehicle.brand} ${vehicle.model}`}
                      onClick={() => setDeletingVehicle(vehicle)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card padding="lg" className={styles.formAside}>
          <h2 className={styles.formTitle}>{editingVehicle ? 'Chỉnh sửa xe' : 'Thêm xe mới'}</h2>

          {formError && (
            <div className={styles.alert} role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <form className={styles.form} onSubmit={handleSubmit(onSubmit)} noValidate>
            <Input
              label="Hãng xe"
              placeholder="Ví dụ: Honda"
              required
              disabled={isSubmitting}
              error={errors.brand?.message}
              {...register('brand')}
            />

            <Input
              label="Dòng xe"
              placeholder="Ví dụ: Vision"
              required
              disabled={isSubmitting}
              error={errors.model?.message}
              {...register('model')}
            />

            <Input
              label="Biển số"
              placeholder="Ví dụ: 59X2-123.45"
              hint="Tùy chọn, tối đa 30 ký tự"
              disabled={isSubmitting}
              error={errors.licensePlate?.message}
              {...register('licensePlate')}
            />

            <Button type="submit" fullWidth loading={isSubmitting}>
              {editingVehicle ? 'Lưu thay đổi' : 'Thêm xe'}
            </Button>

            {editingVehicle && (
              <Button variant="ghost" fullWidth disabled={isSubmitting} onClick={cancelEdit}>
                Hủy chỉnh sửa
              </Button>
            )}
          </form>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(deletingVehicle)}
        title="Xóa phương tiện"
        description={
          deletingVehicle
            ? `Bạn có chắc chắn muốn xóa xe ${deletingVehicle.brand} ${deletingVehicle.model} khỏi danh sách?`
            : ''
        }
        confirmLabel="Xóa xe"
        cancelLabel="Hủy"
        variant="danger"
        loading={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingVehicle(null)}
      />
    </div>
  );
}
