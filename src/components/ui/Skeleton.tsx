import type { CSSProperties } from 'react';
import { cn } from '@/utils/cn';
import styles from './Skeleton.module.css';

export interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string | number;
  className?: string;
}

export function Skeleton({ width = '100%', height = 16, borderRadius, className }: SkeletonProps) {
  const style: CSSProperties = {
    width,
    height,
    borderRadius,
  };

  return <span aria-hidden="true" className={cn(styles.skeleton, className)} style={style} />;
}
