import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { analytics } from '@/services/analytics';
import { useAnalyticsConsentStore } from '@/stores/analyticsConsentStore';
import styles from './AnalyticsConsentBanner.module.css';

export interface AnalyticsConsentBannerProps {
  forceEligible?: boolean;
}

export function AnalyticsConsentBanner({ forceEligible = false }: AnalyticsConsentBannerProps) {
  const consent = useAnalyticsConsentStore((state) => state.consent);
  const setConsent = useAnalyticsConsentStore((state) => state.setConsent);

  const isEligible = forceEligible || analytics.isEligibleEnvironment();
  if (!isEligible || consent !== 'unset') {
    return null;
  }

  return (
    <aside
      className={styles.banner}
      role="region"
      aria-label="Tùy chọn quyền riêng tư và phân tích"
    >
      <div className={styles.header}>
        <ShieldCheck size={18} className={styles.icon} aria-hidden="true" />
        <span>Quyền riêng tư &amp; Cải thiện dịch vụ</span>
      </div>
      <p className={styles.description}>
        MotoFix sử dụng Google Analytics 4 ẩn danh để đo lường hiệu năng và sự cố ứng dụng. Chúng
        tôi không thu thập email, số điện thoại, vị trí GPS hay thông tin cá nhân của bạn.
      </p>
      <div className={styles.actions}>
        <Button type="button" variant="secondary" size="sm" onClick={() => setConsent('denied')}>
          Từ chối
        </Button>
        <Button type="button" variant="primary" size="sm" onClick={() => setConsent('granted')}>
          Đồng ý
        </Button>
      </div>
    </aside>
  );
}
