import { useEffect, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { queryClient } from '@/api/queryClient';
import { AppToaster } from '@/components/ui';
import { bootstrapSession } from '@/features/auth/services/sessionManager';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';

function SessionOrchestrator() {
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);

  useEffect(() => {
    void bootstrapSession();
  }, []);

  useEffect(() => {
    if (status === 'authenticated' && accessToken) {
      wsClient.connect();
    } else if (status === 'unauthenticated') {
      void wsClient.disconnect();
    }
  }, [status, accessToken]);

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
        {children}
        <AppToaster />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
