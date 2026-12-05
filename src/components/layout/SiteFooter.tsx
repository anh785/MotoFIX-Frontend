import { Mail, MapPin, Phone } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import logoMarkBlue from '@/assets/images/logo-mark-blue.png';
import logoMarkRed from '@/assets/images/logo-mark.png';
import { OFFICIAL_CONTACT, SUPPORT_EMAIL_HREF, SUPPORT_PHONE_HREF } from '@/config/contact';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import { getSiteInfoTitle, SITE_INFO_GROUPS, SITE_INFO_LINK_STATE } from './siteInfo';
import styles from './SiteFooter.module.css';

export function SiteFooter() {
  const { pathname } = useLocation();
  const user = useAuthStore((state) => state.user);
  const role = resolveActiveRole(user);
  const homePath = getDefaultRouteForRole(role);

  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Link to={homePath} className={styles.brand}>
          <img
            src={role === 'PROVIDER' ? logoMarkBlue : logoMarkRed}
            alt=""
            className={styles.logo}
          />
          <span className={styles.brandText}>
            <strong className={styles.brandTitle}>
              Moto<span className={styles.brandAccent}>Fix</span>
            </strong>
            <small className={styles.brandSub}>Cứu hộ xe máy lưu động</small>
          </span>
        </Link>

        <div className={styles.cols}>
          {SITE_INFO_GROUPS.map(({ title, topics }) => (
            <nav key={title} className={styles.col} aria-label={title}>
              <h4 className={styles.colTitle}>{title}</h4>
              {topics.map((topic) => {
                const path = `${homePath}/info/${topic}`;
                const label = getSiteInfoTitle(topic);
                return pathname === path ? (
                  <span key={topic} aria-current="page" className={styles.currentTopic}>
                    {label}
                  </span>
                ) : (
                  <Link
                    key={topic}
                    to={path}
                    state={SITE_INFO_LINK_STATE}
                    className={styles.footerLink}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>
          ))}
        </div>

        <ul className={styles.contactList} aria-label="Thông tin liên hệ">
          <li className={styles.contactItem}>
            <Phone size={18} className={styles.contactIcon} aria-hidden="true" />
            <a href={SUPPORT_PHONE_HREF}>{OFFICIAL_CONTACT.hotline}</a>
          </li>
          <li className={styles.contactItem}>
            <Mail size={18} className={styles.contactIcon} aria-hidden="true" />
            <a href={SUPPORT_EMAIL_HREF}>{OFFICIAL_CONTACT.email}</a>
          </li>
          <li className={styles.contactItem}>
            <MapPin size={18} className={styles.contactIcon} aria-hidden="true" />
            <span>{OFFICIAL_CONTACT.address}</span>
          </li>
        </ul>
      </div>
    </footer>
  );
}
