import { useState } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import logoMarkBlue from '@/assets/images/logo-mark-blue.png';
import logoMarkRed from '@/assets/images/logo-mark.png';
import { Button, Modal } from '@/components/ui';
import { OFFICIAL_CONTACT } from '@/config/contact';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import styles from './SiteFooter.module.css';

type FooterInfoTopic = 'about' | 'terms' | 'privacy' | 'helpcenter' | 'contact' | 'faq';

interface InfoEntry {
  title: string;
  sections: Array<{ heading: string; body: string }>;
}

const INFO_CONTENT: Record<Exclude<FooterInfoTopic, 'contact'>, InfoEntry> = {
  about: {
    title: 'Giới thiệu MotoFix',
    sections: [
      {
        heading: 'MotoFix là gì?',
        body: 'MotoFix là nền tảng cứu hộ xe máy lưu động, kết nối người đi xe gặp sự cố với thợ sửa xe phù hợp trong khu vực.',
      },
      {
        heading: 'Chúng tôi làm gì?',
        body: 'Khách hàng gửi vị trí và mô tả sự cố, nhận phản hồi từ thợ và xác nhận báo giá minh bạch trước khi sửa chữa.',
      },
      {
        heading: 'Cam kết vận hành',
        body: 'Thông tin hồ sơ đối tác được xét duyệt rõ ràng, chi phí từng hạng mục được thống nhất trước khi thực hiện.',
      },
    ],
  },
  terms: {
    title: 'Điều khoản sử dụng',
    sections: [
      {
        heading: '1. Phạm vi dịch vụ',
        body: 'MotoFix là nền tảng kết nối giữa khách hàng và đối tác thợ sửa xe. Việc sửa chữa và báo giá được xác nhận trực tiếp giữa hai bên trên hệ thống.',
      },
      {
        heading: '2. Trách nhiệm người dùng',
        body: 'Cung cấp thông tin liên hệ, phương tiện, vị trí và mô tả sự cố chính xác. Không sử dụng tài khoản cho mục đích gian lận.',
      },
      {
        heading: '3. Báo giá và thanh toán',
        body: 'Chi phí chỉ áp dụng sau khi khách hàng đồng ý với báo giá. Mọi hạng mục phát sinh đều cần sự chấp thuận của khách hàng.',
      },
    ],
  },
  privacy: {
    title: 'Chính sách bảo mật',
    sections: [
      {
        heading: 'Thông tin thu thập',
        body: 'Họ tên, số điện thoại, email tài khoản, danh sách phương tiện và vị trí cứu hộ khi bạn sử dụng dịch vụ.',
      },
      {
        heading: 'Mục đích sử dụng',
        body: 'Dữ liệu chỉ được dùng để xác thực tài khoản, kết nối yêu cầu cứu hộ và hỗ trợ giao dịch trên hệ thống MotoFix.',
      },
      {
        heading: 'Quyền quản lý dữ liệu',
        body: 'Bạn có thể cập nhật hồ sơ cá nhân, ảnh đại diện và danh sách xe bất kỳ lúc nào trong mục Tài khoản.',
      },
    ],
  },
  helpcenter: {
    title: 'Trung tâm trợ giúp',
    sections: [
      {
        heading: 'Quản lý xe và tài khoản',
        body: 'Lưu sẵn thông tin xe tại mục Xe của tôi và cập nhật số điện thoại chính xác trong Thông tin cá nhân.',
      },
      {
        heading: 'Theo dõi đơn cứu hộ',
        body: 'Khi có yêu cầu đang xử lý, bạn có thể theo dõi trạng thái mới nhất trực tiếp tại Trang chủ hoặc mục Đơn của tôi.',
      },
      {
        heading: 'Bảo mật đăng nhập',
        body: 'Khuyến nghị đổi mật khẩu định kỳ tại mục Tài khoản > Đổi mật khẩu và đăng xuất khi dùng thiết bị công cộng.',
      },
    ],
  },
  faq: {
    title: 'Câu hỏi thường gặp',
    sections: [
      {
        heading: 'Làm sao để lưu trước thông tin xe máy?',
        body: 'Vào mục Tài khoản > Xe của tôi để thêm hãng xe, dòng xe và biển số.',
      },
      {
        heading: 'Có thể dùng chung tài khoản cho Khách hàng và Thợ không?',
        body: 'Nếu tài khoản của bạn đã được cấp cả hai vai trò Khách hàng và Thợ sửa xe, nút chuyển chế độ sẽ hiển thị trong trang Tài khoản.',
      },
      {
        heading: 'Quên mật khẩu thì xử lý thế nào?',
        body: 'Chọn Quên mật khẩu tại màn hình đăng nhập để nhận hướng dẫn đặt lại mật khẩu qua email đã đăng ký.',
      },
    ],
  },
};

export interface SiteFooterProps {
  homePath?: string;
}

export function SiteFooter({ homePath }: SiteFooterProps) {
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);
  const resolvedHomePath = homePath ?? getDefaultRouteForRole(activeRole);
  const logoSrc = activeRole === 'PROVIDER' ? logoMarkBlue : logoMarkRed;
  const [activeTopic, setActiveTopic] = useState<FooterInfoTopic | null>(null);

  const hotlineDisplay = OFFICIAL_CONTACT.hotline ?? 'Hotline: Đang cập nhật';
  const emailDisplay = OFFICIAL_CONTACT.email ?? 'Email: Đang cập nhật';
  const addressDisplay = OFFICIAL_CONTACT.address ?? 'Địa chỉ: Đang cập nhật';

  return (
    <>
      <footer className={styles.footer}>
        <div className={styles.inner}>
          <Link to={resolvedHomePath} className={styles.brand}>
            <img src={logoSrc} alt="" className={styles.logo} />
            <span className={styles.brandText}>
              <strong className={styles.brandTitle}>
                Moto<span className={styles.brandAccent}>Fix</span>
              </strong>
              <small className={styles.brandSub}>Cứu hộ xe máy lưu động</small>
            </span>
          </Link>

          <div className={styles.cols}>
            <nav className={styles.col} aria-label="Về MotoFix">
              <h4 className={styles.colTitle}>Về MotoFix</h4>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('about')}
              >
                Giới thiệu
              </button>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('terms')}
              >
                Điều khoản sử dụng
              </button>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('privacy')}
              >
                Chính sách bảo mật
              </button>
            </nav>

            <nav className={styles.col} aria-label="Hỗ trợ">
              <h4 className={styles.colTitle}>Hỗ trợ</h4>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('helpcenter')}
              >
                Trung tâm trợ giúp
              </button>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('contact')}
              >
                Liên hệ
              </button>
              <button
                type="button"
                className={styles.footerLink}
                onClick={() => setActiveTopic('faq')}
              >
                Câu hỏi thường gặp
              </button>
            </nav>
          </div>

          <ul className={styles.contactList} aria-label="Thông tin liên hệ">
            <li className={styles.contactItem}>
              <Phone size={18} className={styles.contactIcon} aria-hidden="true" />
              {OFFICIAL_CONTACT.hotline ? (
                <a href={`tel:${OFFICIAL_CONTACT.hotline.replace(/\s+/g, '')}`}>
                  {OFFICIAL_CONTACT.hotline}
                </a>
              ) : (
                <span className={styles.contactMuted}>{hotlineDisplay}</span>
              )}
            </li>
            <li className={styles.contactItem}>
              <Mail size={18} className={styles.contactIcon} aria-hidden="true" />
              {OFFICIAL_CONTACT.email ? (
                <a href={`mailto:${OFFICIAL_CONTACT.email}`}>{OFFICIAL_CONTACT.email}</a>
              ) : (
                <span className={styles.contactMuted}>{emailDisplay}</span>
              )}
            </li>
            <li className={styles.contactItem}>
              <MapPin size={18} className={styles.contactIcon} aria-hidden="true" />
              <span className={OFFICIAL_CONTACT.address ? undefined : styles.contactMuted}>
                {addressDisplay}
              </span>
            </li>
          </ul>
        </div>
      </footer>

      <Modal
        open={Boolean(activeTopic)}
        onClose={() => setActiveTopic(null)}
        title={
          activeTopic === 'contact'
            ? 'Liên hệ MotoFix'
            : activeTopic
              ? INFO_CONTENT[activeTopic].title
              : ''
        }
        footer={<Button onClick={() => setActiveTopic(null)}>Đóng</Button>}
      >
        {activeTopic === 'contact' ? (
          <div className={styles.modalSections}>
            <div className={styles.modalBlock}>
              <h4>Kênh hỗ trợ chính thức</h4>
              <p>Hỗ trợ trực tuyến ngay trong ứng dụng MotoFix ở mục Trang chủ và Đơn của tôi.</p>
            </div>
            <div className={styles.modalBlock}>
              <h4>Hotline</h4>
              <p>
                {OFFICIAL_CONTACT.hotline ?? 'Thông tin hotline chính thức đang được cập nhật.'}
              </p>
            </div>
            <div className={styles.modalBlock}>
              <h4>Email</h4>
              <p>
                {OFFICIAL_CONTACT.email ?? 'Địa chỉ email hỗ trợ chính thức đang được cập nhật.'}
              </p>
            </div>
            <div className={styles.modalBlock}>
              <h4>Địa chỉ</h4>
              <p>{OFFICIAL_CONTACT.address ?? 'Địa chỉ liên hệ chính thức đang được cập nhật.'}</p>
            </div>
          </div>
        ) : activeTopic ? (
          <div className={styles.modalSections}>
            {INFO_CONTENT[activeTopic].sections.map((sec) => (
              <div key={sec.heading} className={styles.modalBlock}>
                <h4>{sec.heading}</h4>
                <p>{sec.body}</p>
              </div>
            ))}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
