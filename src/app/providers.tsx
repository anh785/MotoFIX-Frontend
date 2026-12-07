import { useEffect, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, useLocation, useNavigate } from 'react-router-dom';
import { queryClient } from '@/api/queryClient';
import { AnalyticsConsentBanner } from '@/components/analytics/AnalyticsConsentBanner';
import { AnalyticsTracker } from '@/components/analytics/AnalyticsTracker';
import { AppToaster } from '@/components/ui';
import { bootstrapSession, initMultiTabSessionSync } from '@/features/auth/services/sessionManager';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForRole } from '@/utils/roles';

function SessionOrchestrator() {
  const navigate = useNavigate();
  const location = useLocation();
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);
  const pendingRoleRedirect = useAuthStore((state) => state.pendingRoleRedirect);
  const clearPendingRoleRedirect = useAuthStore((state) => state.clearPendingRoleRedirect);

  useEffect(() => {
    const cleanupSync = initMultiTabSessionSync();
    void bootstrapSession();
    return cleanupSync;
  }, []);

  useEffect(() => {
    if (status === 'authenticated' && accessToken) {
      wsClient.connect();
    } else if (status === 'unauthenticated') {
      void wsClient.disconnect();
    }
  }, [status, accessToken]);

  useEffect(() => {
    if (status !== 'authenticated' || !pendingRoleRedirect) return;
    const targetHome = getDefaultRouteForRole(pendingRoleRedirect);
    if (location.pathname.startsWith(targetHome)) {
      clearPendingRoleRedirect();
    } else {
      navigate(targetHome, { replace: true });
    }
  }, [status, pendingRoleRedirect, clearPendingRoleRedirect, location.pathname, navigate]);

  return null;
}

export interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionOrchestrator />
        <AnalyticsTracker />
        {children}
        <AnalyticsConsentBanner />
        <AppToaster />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
