import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import styles from './AuthLayout.module.css';

export function AuthLayout() {
  useEffect(() => {
    document.body.dataset.theme = 'customer';
  }, []);

  return (
    <main className={styles.authLayout}>
      <Outlet />
    </main>
  );
}
