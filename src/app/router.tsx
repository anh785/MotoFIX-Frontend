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
            <Route path="/customer" element={<CustomerLayout />}>
              <Route
                index
                element={
                  <WorkspaceHomePage
                    heading="Trang chủ Khách hàng"
                    description="Quản lý thông tin tài khoản và sẵn sàng đặt dịch vụ cứu hộ xe máy."
                  />
                }
              />
              <Route
                path="bookings"
                element={
                  <WorkspaceHomePage
                    heading="Đơn cứu hộ của tôi"
                    description="Danh sách các yêu cầu cứu hộ của bạn sẽ hiển thị tại đây."
                  />
                }
              />
              <Route path="account" element={<AccountPage />} />
              <Route path="change-password" element={<ChangePasswordPage />} />
              <Route path="*" element={<Navigate to="/customer" replace />} />
            </Route>
          </Route>

          <Route element={<RoleRoute allowedRoles={['PROVIDER']} />}>
            <Route path="/provider" element={<ProviderLayout />}>
              <Route
                index
                element={
                  <WorkspaceHomePage
                    heading="Trang chủ Đối tác Thợ"
                    description="Không gian làm việc và quản lý phiên dành cho đối tác thợ sửa xe."
                  />
                }
              />
              <Route
                path="bookings"
                element={
                  <WorkspaceHomePage
                    heading="Đơn cứu hộ của thợ"
                    description="Các yêu cầu cứu hộ được phân phối sẽ hiển thị tại đây."
                  />
                }
              />
              <Route
                path="revenue"
                element={
                  <WorkspaceHomePage
                    heading="Doanh thu đối tác"
                    description="Thông tin doanh thu từ các đơn cứu hộ đã hoàn tất sẽ hiển thị tại đây."
                  />
                }
              />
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
