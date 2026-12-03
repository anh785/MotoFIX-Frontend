import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BatteryCharging,
  ChevronRight,
  CircleAlert,
  Disc,
  Headphones,
  MapPin,
  PowerOff,
  Users,
  Wrench,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { normalizeApiError } from '@/api/errorHandler';
import heroScooter from '@/assets/images/hero-scooter.svg';
import processScooter from '@/assets/images/process-scooter.svg';
import { Badge, Button, Card, ErrorState, Modal, Skeleton } from '@/components/ui';
import { OFFICIAL_CONTACT } from '@/config/contact';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useAuthStore } from '@/stores/authStore';
import { BOOKING_STATUS_META } from '@/types/booking';
import {
  COMMON_ISSUES,
  type CommonIssueId,
  type CommonIssuePreset,
} from '../constants/commonIssues';
import styles from './CustomerHomePage.module.css';

const ISSUE_ICONS: Record<CommonIssueId, ReactNode> = {
  'flat-tire': <Disc size={20} />,
  'wont-start': <BatteryCharging size={20} />,
  'engine-stall': <PowerOff size={20} />,
  'brake-issue': <CircleAlert size={20} />,
};

export function CustomerHomePage() {
  const navigate = useNavigate();
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile } = useCurrentUserProfile();
  const {
    data: activeBooking,
    isLoading: bookingLoading,
    isError: bookingError,
    error: bookingErrorObj,
    refetch: refetchBooking,
  } = useActiveBooking();

  useActiveBookingSync(activeBooking?.id);

  const [selectedIssue, setSelectedIssue] = useState<CommonIssuePreset | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);

  const fullName = profile?.fullName || sessionUser?.fullName || 'bạn';
  const shortName = fullName.trim().split(/\s+/).slice(-2).join(' ');
  const hasActiveBooking = Boolean(activeBooking);
  const statusMeta = activeBooking ? BOOKING_STATUS_META[activeBooking.status] : null;

  const handlePrimaryRescueClick = () => {
    if (hasActiveBooking) {
      navigate('/customer/bookings');
      return;
    }
    setSelectedIssue({
      id: 'flat-tire',
      title: 'Tạo yêu cầu cứu hộ',
      description: 'Tính năng đặt đơn cứu hộ trực tiếp trên bản đồ đang được hoàn thiện.',
      presetText:
        'Bạn có thể quản lý sẵn thông tin xe tại mục Xe của tôi để điền nhanh khi đặt cứu hộ.',
    });
  };

  const handleIssueClick = (issue: CommonIssuePreset) => {
    if (hasActiveBooking) {
      navigate('/customer/bookings');
      return;
    }
    setSelectedIssue(issue);
  };

  return (
    <div className={styles.container}>
      <section className={styles.greeting}>
        <div className={styles.greetingCopy}>
          <h2 className={styles.helloLine}>
            Chào {shortName}
            <span className={styles.helloAccent}>.</span>
          </h2>
          <p className={styles.greetingSub}>Xe gặp vấn đề? MotoFix luôn sẵn sàng hỗ trợ bạn.</p>
        </div>
        <img src={heroScooter} alt="Minh họa xe máy cứu hộ MotoFix" className={styles.heroImg} />
      </section>

      {bookingLoading ? (
        <div className={styles.skeletonBox} aria-label="Đang kiểm tra đơn cứu hộ hiện tại">
          <Skeleton height={16} width="35%" />
          <Skeleton height={20} width="65%" />
        </div>
      ) : bookingError ? (
        <Card padding="sm">
          <ErrorState
            title="Không thể kiểm tra đơn cứu hộ hiện tại"
            description={normalizeApiError(bookingErrorObj).message}
            onRetry={() => void refetchBooking()}
          />
        </Card>
      ) : activeBooking && statusMeta ? (
        <section className={styles.activeCard} aria-label="Đơn cứu hộ đang hoạt động">
          <div className={styles.activeMain}>
            <div className={styles.activeTop}>
              <span className={styles.activeLabel}>Đơn cứu hộ đang hoạt động</span>
              <Badge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
            </div>
            <strong className={styles.activeTitle}>
              {activeBooking.vehicleBrand || activeBooking.vehicleModel
                ? `${activeBooking.vehicleBrand ?? ''} ${activeBooking.vehicleModel ?? ''}`.trim()
                : 'Yêu cầu cứu hộ xe máy'}
              {activeBooking.vehicleLicensePlate ? ` · ${activeBooking.vehicleLicensePlate}` : ''}
            </strong>
            <span className={styles.activeMeta}>
              {activeBooking.problemDescription}
              {activeBooking.address ? ` · ${activeBooking.address}` : ''}
            </span>
          </div>

          <Button
            size="md"
            leftIcon={<Wrench size={16} />}
            onClick={() => navigate('/customer/bookings')}
          >
            Theo dõi đơn cứu hộ
          </Button>
        </section>
      ) : null}

      {!bookingError && (
        <section className={styles.ctaBanner}>
          <Button
            size="lg"
            fullWidth
            className={styles.primaryCta}
            leftIcon={<Wrench size={18} />}
            rightIcon={<ArrowRight size={18} />}
            onClick={handlePrimaryRescueClick}
          >
            {hasActiveBooking ? 'Theo dõi đơn cứu hộ' : 'Yêu cầu cứu hộ'}
          </Button>
        </section>
      )}

      <section className={styles.sectionCard}>
        <h3 className={styles.sectionTitle}>Xe bạn gặp sự cố gì?</h3>
        <p className={styles.sectionLead}>
          {hasActiveBooking
            ? 'Bạn đang có đơn cứu hộ hoạt động. Nhấn vào từng mục để theo dõi đơn hiện tại.'
            : 'Chọn nhóm sự cố thường gặp để xem mô tả gợi ý khi yêu cầu cứu hộ.'}
        </p>

        <div className={styles.issueGrid}>
          {COMMON_ISSUES.map((issue) => (
            <button
              key={issue.id}
              type="button"
              className={styles.issueBtn}
              disabled={bookingError}
              onClick={() => handleIssueClick(issue)}
            >
              <span className={styles.issueIcon} aria-hidden="true">
                {ISSUE_ICONS[issue.id]}
              </span>
              <strong className={styles.issueTitle}>{issue.title}</strong>
              <span className={styles.issueDesc}>{issue.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={styles.processBox}>
        <div className={styles.processMain}>
          <h3 className={styles.processTitle}>
            Cứu hộ cùng Moto<span className={styles.helloAccent}>Fix</span>
          </h3>
          <p className={styles.sectionLead}>
            Chỉ với 3 bước đơn giản, bạn có thể kết nối với thợ sửa xe gần nhất.
          </p>

          <ol className={styles.processSteps}>
            <li className={styles.processStep}>
              <span className={styles.processIcon} aria-hidden="true">
                <MapPin size={22} />
              </span>
              <div>
                <strong className={styles.processStepTitle}>01. Gửi yêu cầu</strong>
                <span className={styles.processStepDesc}>
                  Cung cấp vị trí và mô tả sự cố của xe.
                </span>
              </div>
            </li>

            <li className={styles.processArrow} aria-hidden="true">
              <ChevronRight size={20} />
            </li>

            <li className={styles.processStep}>
              <span className={styles.processIcon} aria-hidden="true">
                <Users size={22} />
              </span>
              <div>
                <strong className={styles.processStepTitle}>02. Chọn thợ sửa xe</strong>
                <span className={styles.processStepDesc}>
                  Lựa chọn thợ phù hợp với nhu cầu của bạn.
                </span>
              </div>
            </li>

            <li className={styles.processArrow} aria-hidden="true">
              <ChevronRight size={20} />
            </li>

            <li className={styles.processStep}>
              <span className={styles.processIcon} aria-hidden="true">
                <Wrench size={22} />
              </span>
              <div>
                <strong className={styles.processStepTitle}>03. Sửa chữa và thanh toán</strong>
                <span className={styles.processStepDesc}>
                  Xác nhận báo giá, sửa chữa và hoàn tất đơn.
                </span>
              </div>
            </li>
          </ol>
        </div>

        <img src={processScooter} alt="Quy trình cứu hộ MotoFix" className={styles.processImg} />
      </section>

      <section className={styles.supportBox}>
        <div className={styles.supportLeft}>
          <Headphones size={34} className={styles.supportIcon} aria-hidden="true" />
          <div>
            <strong className={styles.supportTitle}>Bạn cần thêm sự trợ giúp?</strong>
            <span className={styles.supportDesc}>
              Đội ngũ MotoFix luôn sẵn sàng lắng nghe và hỗ trợ bạn.
            </span>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className={styles.supportBtn}
          onClick={() => setSupportOpen(true)}
        >
          Liên hệ hỗ trợ
        </Button>
      </section>

      <Modal
        open={Boolean(selectedIssue)}
        onClose={() => setSelectedIssue(null)}
        title={selectedIssue?.title ?? 'Thông tin sự cố'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedIssue(null)}>
              Đóng
            </Button>
            <Button
              leftIcon={<ArrowRight size={15} />}
              onClick={() => {
                setSelectedIssue(null);
                navigate('/customer/vehicles');
              }}
            >
              Quản lý xe của tôi
            </Button>
          </>
        }
      >
        <p>{selectedIssue?.presetText}</p>
      </Modal>

      <Modal
        open={supportOpen}
        onClose={() => setSupportOpen(false)}
        title="Hỗ trợ khách hàng MotoFix"
        footer={<Button onClick={() => setSupportOpen(false)}>Đóng</Button>}
      >
        <div className={styles.supportModalBody}>
          <p>
            Bạn có thể theo dõi trạng thái đơn trực tiếp tại mục Đơn của tôi hoặc cập nhật thông tin
            tài khoản, phương tiện tại mục Tài khoản.
          </p>
          <p>
            <strong>Hotline:</strong> {OFFICIAL_CONTACT.hotline ?? 'Đang cập nhật'}
          </p>
          <p>
            <strong>Email hỗ trợ:</strong> {OFFICIAL_CONTACT.email ?? 'Đang cập nhật'}
          </p>
        </div>
      </Modal>
    </div>
  );
}
