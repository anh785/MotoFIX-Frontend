import { useState } from 'react';
import { Check, ChevronRight, ClipboardList } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
} from '@/features/bookings/utils/phase08Utils';
import { BOOKING_STATUS_META, getBookingFlowStepIndex, type ActiveBooking } from '@/types/booking';
import { useBookingOffers } from '@/features/bookings/hooks/useBookingFlow';
import type { PublicProviderProfileResponse } from '@/types/provider';
import { cn } from '@/utils/cn';
import { toSafeHttpUrl } from '@/utils/safeUrl';
import { RescueRequestDialog } from './RescueRequestDialog';
import styles from './BookingFlowHeader.module.css';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'] as const;

export interface BookingFlowHeaderProps {
  booking: ActiveBooking;
  role: 'CUSTOMER' | 'PROVIDER';
  providerProfile?: PublicProviderProfileResponse | null;
}

export function BookingFlowHeader({ booking, role, providerProfile }: BookingFlowHeaderProps) {
  const [open, setOpen] = useState(false);
  const showSelectedProvider = role === 'CUSTOMER' && Boolean(booking.providerId);
  const { data: offers } = useBookingOffers(booking.id, open && showSelectedProvider);
  const selectedOffer = offers?.find((offer) => offer.providerId === booking.providerId);

  const currentStep = getBookingFlowStepIndex(booking.status);
  const statusMeta = BOOKING_STATUS_META[booking.status];
  const vehicleTitle =
    [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
    'Yêu cầu cứu hộ xe máy';

  return (
    <>
      <div className={styles.stepbar} aria-label="Tiến trình cứu hộ năm bước">
        {FLOW_STEPS.map((label, index) => {
          const isDone = index < currentStep || booking.status === 'COMPLETED';
          const isCurrent =
            index === currentStep &&
            booking.status !== 'COMPLETED' &&
            booking.status !== 'CANCELLED';
          return (
            <div
              key={label}
              className={cn(
                styles.stepItem,
                isDone && styles.stepDone,
                isCurrent && styles.stepCurrent,
              )}
            >
              <span className={styles.stepNode} aria-hidden="true">
                {isDone ? <Check size={14} /> : index + 1}
              </span>
              <span className={styles.stepLabel}>{label}</span>
            </div>
          );
        })}
      </div>

      <div className={styles.peekRow}>
        <button
          type="button"
          className={styles.peekButton}
          onClick={() => setOpen(true)}
          aria-label="Mở chi tiết yêu cầu cứu hộ"
        >
          <span className={styles.peekLeft}>
            <ClipboardList size={16} aria-hidden="true" />
            <span>Chi tiết yêu cầu · {vehicleTitle}</span>
          </span>
          <span className={styles.peekRight}>
            <span>{booking.id.slice(0, 8)}</span>
            <ChevronRight size={15} aria-hidden="true" />
          </span>
        </button>

        <Badge tone={statusMeta.tone} dot>
          {statusMeta.label}
        </Badge>
      </div>

      {role === 'CUSTOMER' ? (
        <RescueRequestDialog
          booking={booking}
          open={open}
          onClose={() => setOpen(false)}
          mechanic={
            showSelectedProvider
              ? {
                  name: selectedOffer?.fullName,
                  businessName: selectedOffer?.businessName || providerProfile?.businessName,
                  avatarUrl: selectedOffer?.avatarUrl,
                  ratingAvg: providerProfile?.ratingAvg ?? selectedOffer?.ratingAvg,
                  ratingCount: providerProfile?.ratingCount ?? selectedOffer?.ratingCount,
                }
              : undefined
          }
        />
      ) : (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Chi tiết yêu cầu cứu hộ"
          footer={<Button onClick={() => setOpen(false)}>Đóng</Button>}
        >
          <div className={styles.modalBody}>
            <div className={styles.modalRow}>
              <span>Mã đơn</span>
              <strong>{booking.id}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Trạng thái</span>
              <strong>{statusMeta.label}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Xe cần sửa</span>
              <strong>{vehicleTitle}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Biển số</span>
              <strong>{booking.vehicleLicensePlate || 'Chưa cung cấp'}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Mô tả sự cố</span>
              <strong>{booking.problemDescription}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Vị trí cứu hộ</span>
              <strong>{booking.address || `${booking.latitude}, ${booking.longitude}`}</strong>
            </div>
            <div className={styles.modalRow}>
              <span>Thời gian tạo</span>
              <strong>{formatBackendDateTime(booking.createdAt)}</strong>
            </div>
            {booking.status === 'COMPLETED' && (
              <>
                <div className={styles.modalRow}>
                  <span>Hoàn tất thanh toán</span>
                  <strong>{formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}</strong>
                </div>
                <div className={styles.modalRow}>
                  <span>Phương thức thanh toán</span>
                  <strong>{formatPaymentMethodLabel(booking.paymentMethod)}</strong>
                </div>
              </>
            )}
            {booking.media && booking.media.length > 0 && (
              <div className={styles.mediaSection}>
                <span className={styles.mediaTitle}>
                  Ảnh / video đính kèm ({booking.media.length})
                </span>
                <div className={styles.mediaGrid}>
                  {booking.media.map((m, idx) => {
                    const safeUrl = toSafeHttpUrl(m.url);
                    if (!safeUrl) return null;
                    return m.type === 'IMAGE' ? (
                      <a
                        key={`${safeUrl}-${idx}`}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.mediaThumb}
                      >
                        <img src={safeUrl} alt={`Ảnh sự cố ${idx + 1}`} loading="lazy" />
                      </a>
                    ) : (
                      <a
                        key={`${safeUrl}-${idx}`}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.videoLink}
                      >
                        Xem video {idx + 1}
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            <p className={styles.dtoLimitNote}>Mã khách hàng: {booking.customerId}.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
