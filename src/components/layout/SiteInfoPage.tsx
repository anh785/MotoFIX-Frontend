import { useEffect } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Card } from '@/components/ui';
import { OFFICIAL_CONTACT, SUPPORT_EMAIL_HREF, SUPPORT_PHONE_HREF } from '@/config/contact';
import {
  INFO_CONTENT,
  getSiteInfoTitle,
  isFooterInfoTopic,
  SITE_INFO_LINK_STATE,
} from './siteInfo';
import styles from './SiteInfoPage.module.css';

interface SiteInfoPageProps {
  homePath: '/customer' | '/provider';
}

export function SiteInfoPage({ homePath }: SiteInfoPageProps) {
  const { topic } = useParams<{ topic: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [topic]);

  if (!isFooterInfoTopic(topic)) return <Navigate to={homePath} replace />;

  const entry = topic === 'contact' ? null : INFO_CONTENT[topic];

  return (
    <div className={styles.page}>
      {location.state?.fromSiteInfoLink === true ? (
        <button type="button" className={styles.back} onClick={() => navigate(-1)}>
          <ArrowLeft size={19} aria-hidden="true" /> Quay lại
        </button>
      ) : (
        <Link to={homePath} className={styles.back}>
          <ArrowLeft size={19} aria-hidden="true" /> Quay lại
        </Link>
      )}
      <h2 className={styles.title}>{entry?.title ?? getSiteInfoTitle(topic)}</h2>
      <Card padding="lg" className={styles.card}>
        {topic === 'contact' ? (
          <>
            <section>
              <h3>Hotline</h3>
              <p>
                <a href={SUPPORT_PHONE_HREF}>{OFFICIAL_CONTACT.hotline}</a> · Hỗ trợ 24/7
              </p>
            </section>
            <section>
              <h3>Email</h3>
              <p>
                <a href={SUPPORT_EMAIL_HREF}>{OFFICIAL_CONTACT.email}</a>
              </p>
            </section>
            <section>
              <h3>Địa chỉ</h3>
              <p>{OFFICIAL_CONTACT.address}</p>
            </section>
            <section>
              <h3>Thời gian phản hồi</h3>
              <p>Email được phản hồi trong vòng 24 giờ làm việc.</p>
            </section>
          </>
        ) : topic === 'faq' ? (
          entry?.sections.map(({ heading, body }) => (
            <details key={heading}>
              <summary>{heading}</summary>
              <p>{body}</p>
            </details>
          ))
        ) : (
          entry?.sections.map(({ heading, body }) => (
            <section key={heading}>
              <h3>{heading}</h3>
              <p>{body}</p>
            </section>
          ))
        )}
      </Card>
      {topic === 'helpcenter' && (
        <div className={styles.related}>
          <Link to={`${homePath}/info/faq`} state={SITE_INFO_LINK_STATE}>
            Câu hỏi thường gặp <ChevronRight size={17} aria-hidden="true" />
          </Link>
          <Link to={`${homePath}/info/contact`} state={SITE_INFO_LINK_STATE}>
            Liên hệ <ChevronRight size={17} aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  );
}
