import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageLoading } from '@/components/ui';
import { VoiceCallProvider } from '@/features/voice/context/VoiceCallProvider';
import { useAuthStore } from '@/stores/authStore';

export function ProtectedRoute() {
  const location = useLocation();
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);

  if (status === 'bootstrapping') {
    return <PageLoading message="Đang xác minh phiên đăng nhập..." />;
  }

  if (status !== 'authenticated' || !accessToken) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return (
    <VoiceCallProvider>
      <Outlet />
    </VoiceCallProvider>
  );
}
