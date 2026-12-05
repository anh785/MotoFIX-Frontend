import { Star } from 'lucide-react';
import { Avatar, Button, Modal } from '@/components/ui';
import type { ActiveBooking } from '@/types/booking';
import { toSafeHttpUrl } from '@/utils/safeUrl';
import { formatBackendDateTime, formatShortBookingCode } from '../utils/phase08Utils';
import styles from './RescueRequestDialog.module.css';

interface MechanicIdentityProps {
  name?: string | null;
  businessName?: string | null;
  avatarUrl?: string | null;
  ratingAvg?: number | null;
  ratingCount?: number;
}

export function MechanicIdentity({
  name,
  businessName,
  avatarUrl,
  ratingAvg,
  ratingCount,
}: MechanicIdentityProps) {
  const displayName = name || businessName || 'Thợ sửa xe';

  return (
    <div className={styles.mechanic}>
      <Avatar size="lg" className={styles.avatar} name={displayName} src={avatarUrl} />
      <div>
        <strong className={styles.name}>{displayName}</strong>
        {name && businessName && <p>{businessName}</p>}
        {ratingAvg != null && (
          <span className={styles.rating}>
            <Star size={19} aria-hidden="true" />
            {ratingAvg.toFixed(1)} / 5{ratingCount != null && ` · ${ratingCount} đánh giá`}
          </span>
        )}
      </div>
    </div>
  );
}

interface RescueRequestDialogProps {
  booking: ActiveBooking;
  open: boolean;
  onClose: () => void;
  mechanic?: MechanicIdentityProps;
}

export function RescueRequestDialog({
  booking,
  mechanic,
  open,
  onClose,
}: RescueRequestDialogProps) {
  const vehicleTitle = [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ');
  const rows = [
    ['Xe cần sửa', vehicleTitle || 'Yêu cầu cứu hộ xe máy'],
    ['Biển số', booking.vehicleLicensePlate || 'Chưa cung cấp'],
    ['Mô tả sự cố', booking.problemDescription],
    ['Vị trí cứu hộ', booking.address || `${booking.latitude}, ${booking.longitude}`],
  ];
  const media = (booking.media ?? []).flatMap((item) => {
    const url = toSafeHttpUrl(item.url);
    return url ? [{ url, type: item.type }] : [];
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chi tiết yêu cầu"
      eyebrow={`${formatShortBookingCode(booking.id)} · ${formatBackendDateTime(booking.createdAt)}`}
      wide
      footer={<Button onClick={onClose}>Đóng</Button>}
    >
      <dl className={styles.rows}>
        {rows.map(([label, value]) => (
          <div key={label} className={styles.row}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {media.length > 0 && (
        <section className={styles.section}>
          <h3>Ảnh / video đính kèm</h3>
          <div className={styles.media}>
            {media.map(({ url, type }, index) => (
              <a key={`${url}-${index}`} href={url} target="_blank" rel="noopener noreferrer">
                {type === 'IMAGE' ? (
                  <img src={url} alt={`Ảnh sự cố ${index + 1}`} loading="lazy" />
                ) : (
                  `Xem video ${index + 1}`
                )}
              </a>
            ))}
          </div>
        </section>
      )}

      {mechanic && (
        <section className={styles.section}>
          <h3>Thợ đã chọn</h3>
          <MechanicIdentity {...mechanic} />
        </section>
      )}
    </Modal>
  );
}
