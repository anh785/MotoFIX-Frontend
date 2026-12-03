import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';
import styles from './Card.module.css';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md' | 'lg';
  children: ReactNode;
}

export function Card({ padding = 'md', children, className, ...props }: CardProps) {
  return (
    <div className={cn(styles.card, styles[padding], className)} {...props}>
      {children}
    </div>
  );
}
