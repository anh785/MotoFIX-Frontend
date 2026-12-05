import logoMarkRed from '@/assets/images/logo-mark.png';
import logoMarkBlue from '@/assets/images/logo-mark-blue.png';
import { cn } from '@/utils/cn';
import styles from './BrandLogo.module.css';

export type BrandTheme = 'customer' | 'provider' | 'admin';

export interface BrandLogoProps {
  theme?: BrandTheme;
  subtitle?: string;
  size?: 'regular' | 'large';
}

export function BrandLogo({ theme = 'customer', subtitle, size = 'regular' }: BrandLogoProps) {
  const logoSrc = theme === 'provider' ? logoMarkBlue : logoMarkRed;

  return (
    <span className={cn(styles.brand, size === 'large' && styles.large)}>
      <img src={logoSrc} alt="" className={styles.mark} />
      <span className={styles.text}>
        <span className={styles.word}>
          Moto<span className={styles.wordAccent}>Fix</span>
        </span>
        {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
      </span>
    </span>
  );
}
