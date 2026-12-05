import { useState } from 'react';
import { cn } from '@/utils/cn';
import { toSafeAvatarUrl } from '@/utils/safeUrl';
import styles from './Avatar.module.css';

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function getInitials(name?: string | null): string {
  if (!name) return 'MF';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const safeSrc = toSafeAvatarUrl(src);

  return (
    <span className={cn(styles.avatar, styles[size], className)} aria-label={name || 'Avatar'}>
      {safeSrc && !imgError ? (
        <img
          src={safeSrc}
          alt={name || 'Avatar'}
          loading="lazy"
          className={styles.img}
          onError={() => setImgError(true)}
        />
      ) : (
        getInitials(name)
      )}
    </span>
  );
}
