import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageLoading } from '@/components/ui';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { CustomerLayout } from '@/layouts/CustomerLayout';
import { ProviderLayout } from '@/layouts/ProviderLayout';
import { GuestRoute } from './guards/GuestRoute';
import { ProtectedRoute } from './guards/ProtectedRoute';
import { RoleRoute } from './guards/RoleRoute';
import { RootRedirect } from './guards/RootRedirect';

const LoginPage = lazy(() =>
  import('@/features/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('@/features/auth/pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/pages/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/pages/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const AccountPage = lazy(() =>
  import('@/features/auth/pages/AccountPage').then((m) => ({ default: m.AccountPage })),
);
const ChangePasswordPage = lazy(() =>
  import('@/features/auth/pages/ChangePasswordPage').then((m) => ({
    default: m.ChangePasswordPage,
  })),
);
const CustomerHomePage = lazy(() =>
  import('@/features/customer/pages/CustomerHomePage').then((m) => ({
    default: m.CustomerHomePage,
  })),
);
const CustomerBookingsPage = lazy(() =>
  import('@/features/customer/pages/CustomerBookingsPage').then((m) => ({
    default: m.CustomerBookingsPage,
  })),
);
const RescueLocationPage = lazy(() =>
  import('@/features/bookings/pages/RescueLocationPage').then((m) => ({
    default: m.RescueLocationPage,
  })),
);
const RescueDetailsPage = lazy(() =>
  import('@/features/bookings/pages/RescueDetailsPage').then((m) => ({
    default: m.RescueDetailsPage,
  })),
);
const CustomerBookingPage = lazy(() =>
  import('@/features/bookings/pages/CustomerBookingPage').then((m) => ({
    default: m.CustomerBookingPage,
  })),
);
const ProviderJobDetailPage = lazy(() =>
  import('@/features/provider/pages/ProviderJobDetailPage').then((m) => ({
    default: m.ProviderJobDetailPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const VehiclesPage = lazy(() =>
  import('@/features/vehicles/pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage })),
);
const ProviderHomePage = lazy(() =>
  import('@/features/provider/pages/ProviderHomePage').then((m) => ({
    default: m.ProviderHomePage,
  })),
);
const ProviderProfilePage = lazy(() =>
  import('@/features/provider/pages/ProviderProfilePage').then((m) => ({
    default: m.ProviderProfilePage,
  })),
);
const ProviderOfferDetailPage = lazy(() =>
  import('@/features/provider/pages/ProviderOfferDetailPage').then((m) => ({
    default: m.ProviderOfferDetailPage,
  })),
);
const ProviderBookingsPage = lazy(() =>
  import('@/features/provider/pages/ProviderBookingsPage').then((m) => ({
    default: m.ProviderBookingsPage,
  })),
);
const ProviderRevenuePage = lazy(() =>
  import('@/features/provider/pages/ProviderRevenuePage').then((m) => ({
    default: m.ProviderRevenuePage,
  })),
);
const ProviderReviewsPage = lazy(() =>
  import('@/features/provider/pages/ProviderReviewsPage').then((m) => ({
    default: m.ProviderReviewsPage,
  })),
);
const WorkspaceHomePage = lazy(() =>
  import('./pages/WorkspaceHomePage').then((m) => ({ default: m.WorkspaceHomePage })),
);
const ForbiddenPage = lazy(() =>
  import('./pages/ForbiddenPage').then((m) => ({ default: m.ForbiddenPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

export function AppRoutes() {
  return (
    <Suspense fallback={<PageLoading message="Đang tải trang..." />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />

        <Route element={<GuestRoute />}>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/forbidden" element={<ForbiddenPage />} />

          <Route element={<RoleRoute allowedRoles={['CUSTOMER']} />}>
            <Route path="/customer/rescue" element={<RescueLocationPage />} />
            <Route path="/customer/rescue/details" element={<RescueDetailsPage />} />
            <Route path="/customer/bookings/:bookingId" element={<CustomerBookingPage />} />

            <Route path="/customer" element={<CustomerLayout />}>
              <Route index element={<CustomerHomePage />} />
              <Route path="bookings" element={<CustomerBookingsPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="vehicles" element={<VehiclesPage />} />
              <Route path="provider-register" element={<ProviderProfilePage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="change-password" element={<ChangePasswordPage />} />
              <Route path="*" element={<Navigate to="/customer" replace />} />
            </Route>
          </Route>

          <Route element={<RoleRoute allowedRoles={['PROVIDER']} />}>
            <Route path="/provider" element={<ProviderLayout />}>
              <Route index element={<ProviderHomePage />} />
              <Route path="offers/:offerId" element={<ProviderOfferDetailPage mode="incoming" />} />
              <Route
                path="accepted-offers/:offerId"
                element={<ProviderOfferDetailPage mode="accepted" />}
              />
              <Route path="bookings" element={<ProviderBookingsPage />} />
              <Route path="bookings/:bookingId" element={<ProviderJobDetailPage />} />
              <Route path="revenue" element={<ProviderRevenuePage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="provider-profile" element={<ProviderProfilePage />} />
              <Route path="reviews" element={<ProviderReviewsPage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="change-password" element={<ChangePasswordPage />} />
              <Route path="*" element={<Navigate to="/provider" replace />} />
            </Route>
          </Route>

          <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route
                index
                element={
                  <WorkspaceHomePage
                    heading="Bảng điều hành Quản trị viên"
                    description="Không gian quản trị và giám sát hệ thống cứu hộ MotoFix."
                  />
                }
              />
              <Route
                path="providers"
                element={
                  <WorkspaceHomePage
                    heading="Duyệt hồ sơ thợ"
                    description="Danh sách hồ sơ đối tác thợ chờ xét duyệt sẽ hiển thị tại đây."
                  />
                }
              />
              <Route path="account" element={<AccountPage />} />
              <Route path="change-password" element={<ChangePasswordPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
