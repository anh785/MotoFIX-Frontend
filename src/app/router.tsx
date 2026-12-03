import { Navigate, Route, Routes } from 'react-router-dom';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { CustomerLayout } from '@/layouts/CustomerLayout';
import { ProviderLayout } from '@/layouts/ProviderLayout';
import { GuestRoute } from './guards/GuestRoute';
import { ProtectedRoute } from './guards/ProtectedRoute';
import { RoleRoute } from './guards/RoleRoute';
import { RootRedirect } from './guards/RootRedirect';
import { ForbiddenPage } from './pages/ForbiddenPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { WorkspacePlaceholderPage } from './pages/WorkspacePlaceholderPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />

      <Route element={<GuestRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/forbidden" element={<ForbiddenPage />} />

        <Route element={<RoleRoute allowedRoles={['CUSTOMER']} />}>
          <Route path="/customer" element={<CustomerLayout />}>
            <Route
              index
              element={
                <WorkspacePlaceholderPage
                  heading="Không gian Khách hàng"
                  description="Nền tảng điều hướng và xác thực cho khách hàng MotoFix đã sẵn sàng."
                />
              }
            />
            <Route
              path="bookings"
              element={
                <WorkspacePlaceholderPage
                  heading="Đơn cứu hộ của tôi"
                  description="Chức năng quản lý đơn cứu hộ khách hàng sẽ được triển khai ở Phase tiếp theo."
                />
              }
            />
            <Route
              path="account"
              element={
                <WorkspacePlaceholderPage
                  heading="Tài khoản Khách hàng"
                  description="Thông tin hồ sơ cá nhân đồng bộ trực tiếp từ Spring Boot Backend."
                />
              }
            />
            <Route path="*" element={<Navigate to="/customer" replace />} />
          </Route>
        </Route>

        <Route element={<RoleRoute allowedRoles={['PROVIDER']} />}>
          <Route path="/provider" element={<ProviderLayout />}>
            <Route
              index
              element={
                <WorkspacePlaceholderPage
                  heading="Không gian Đối tác Thợ"
                  description="Nền tảng điều hướng và xác thực cho đối tác thợ sửa xe MotoFix đã sẵn sàng."
                />
              }
            />
            <Route
              path="bookings"
              element={
                <WorkspacePlaceholderPage
                  heading="Đơn cứu hộ của thợ"
                  description="Chức năng nhận và xử lý đơn cứu hộ sẽ được triển khai ở Phase tiếp theo."
                />
              }
            />
            <Route
              path="revenue"
              element={
                <WorkspacePlaceholderPage
                  heading="Doanh thu đối tác"
                  description="Báo cáo doanh thu của thợ sẽ được tích hợp ở Phase tiếp theo."
                />
              }
            />
            <Route
              path="account"
              element={
                <WorkspacePlaceholderPage
                  heading="Tài khoản Đối tác"
                  description="Thông tin hồ sơ cá nhân đồng bộ trực tiếp từ Spring Boot Backend."
                />
              }
            />
            <Route path="*" element={<Navigate to="/provider" replace />} />
          </Route>
        </Route>

        <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route
              index
              element={
                <WorkspacePlaceholderPage
                  heading="Bảng điều hành Quản trị viên"
                  description="Nền tảng điều hướng và xác thực cho quản trị viên MotoFix đã sẵn sàng."
                />
              }
            />
            <Route
              path="providers"
              element={
                <WorkspacePlaceholderPage
                  heading="Duyệt hồ sơ thợ"
                  description="Nghiệp vụ kiểm duyệt đối tác thợ sửa xe sẽ được tích hợp ở Phase tiếp theo."
                />
              }
            />
            <Route
              path="account"
              element={
                <WorkspacePlaceholderPage
                  heading="Tài khoản Quản trị viên"
                  description="Thông tin hồ sơ quản trị đồng bộ trực tiếp từ Spring Boot Backend."
                />
              }
            />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
