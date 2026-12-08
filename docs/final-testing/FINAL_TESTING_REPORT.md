# Báo Cáo Kiểm Thử Cuối (Final Testing) — Đồ Án MotoFix

## 1. Thông tin đợt kiểm thử

- **Thời điểm hoàn thiện**: `2026-12-08 13:34 (UTC+7)`
- **Frontend**: `MotoFIX-Frontend` — nhánh `develop`, commit `5a2c232` (`feat: configure staging environment and CI/CD`) + bổ sung `scripts/run-final-e2e.mjs`, `scripts/run-final-testing.ps1`
- **Backend**: `IE104-InternetVaCongNgheWeb-Backend` — nhánh `develop`, commit `7c28f73` (`ci: generate valid base64 JWT_SECRET via openssl for backend tests`) + bổ sung `jacoco-maven-plugin:0.8.12` và sửa fixture `problemDescription` trong `BE05StateMachineAndQuoteVersionTests`, `BE07RealStompIntegrationTests`
- **Môi trường kiểm thử**:
  - OS: Windows 11
  - Frontend runtime: Node.js `v22.13.0`, Vite `6.4.6`, Vitest `3.2.7` (`@vitest/coverage-v8`), Playwright `1.51.1` (Chromium)
  - Backend runtime: Java `17.0.12`, Maven `3.9.16`, Spring Boot `4.1.1`, JaCoCo `0.8.12`
  - Ephemeral Database: Docker `postgis/postgis:16-3.4` (`motofix_ci` khởi tạo từ `template0` + `supabase-staging-init.sql` + `supabase-staging-seed.sql`). **Tuyệt đối không sử dụng Database Production để chạy test có ghi dữ liệu.**

---

## 2. Tổng hợp thống kê PASS / FAIL / ERROR / SKIP

| Nhóm kiểm thử | Môi trường | Tổng | PASS | FAIL | ERROR | SKIP | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---|
| **FE Static Checks** (`tsc`, `eslint`, `vite build`) | Local | 3 | **3** | 0 | 0 | 0 | 0 lỗi TS, 0 lỗi ESLint, build `dist/` trong `8.62s` |
| **FE Unit & Component** (`vitest --coverage`, 37 files) | Local (jsdom) | 129 | **129** | 0 | 0 | 0 | Đạt 100% |
| **FE Playwright E2E — Mocked** (`admin-routing.spec.ts`) | Localhost + Mock API | 2 | **2** | 0 | 0 | 0 | Kiểm tra RBAC Admin, reload & multi-tab |
| **FE+BE Full-Stack E2E** (`scripts/run-final-e2e.mjs`) | Localhost + BE JAR + Docker PostGIS | 10 | **10** | 0 | 0 | 0 | Desktop (`1440x900`) & Mobile (`390x844`), 7 ảnh PNG |
| **BE Full Suite** (`mvnw test jacoco:report`, 37 classes) | Docker `postgis/postgis:16-3.4` độc lập | 366 | **366** | **0** | **0** | **0** | Đã sửa fixture BE05 & BE07 (`BUILD SUCCESS` trong `2m19s`) |
| **BE Package Build** (`mvnw package -DskipTests`) | Local | 1 | **1** | 0 | 0 | 0 | `target/motofix-0.0.1-SNAPSHOT.jar` |
| **Live Deployed Staging** (`motofix-backend-staging.onrender.com`) | Staging Online | — | — | — | — | — | Probe `GET /health` timeout (10s) — cần chạy lại bằng `-Mode Staging -StagingUrl` sau khi bạn deploy/cấp URL Staging thật |

---

## 3. So sánh Trước / Sau khi sửa lỗi Fixture Backend

| Test Suite | Trước khi sửa | Sau khi sửa | Nguyên nhân & Cách xử lý |
|---|---|---|---|
| `BE05StateMachineAndQuoteVersionTests` (13 tests) | 0 PASS / 5 FAIL / 8 ERROR | **13 PASS / 0 FAIL / 0 ERROR** | `createBookingInStatus()` tạo `new Booking()` thiếu `setProblemDescription(...)`, vi phạm ràng buộc `NOT NULL` của bảng `bookings`. Đã bổ sung `b.setProblemDescription("Xe gặp sự cố test BE05")` trong fixture test; **không** sửa nghiệp vụ hay nới lỏng DB. |
| `BE07RealStompIntegrationTests` (5 tests) | 4 PASS / 0 FAIL / 1 ERROR | **5 PASS / 0 FAIL / 0 ERROR** | `testAdminRestrictedFromPersonalBookingTopics_RealStomp()` thiếu `booking.setProblemDescription(...)`. Đã bổ sung `booking.setProblemDescription("Xe gặp sự cố test BE07")` trong fixture test. |
| **Tổng toàn Backend (37 test classes)** | 352 PASS / 5 FAIL / 9 ERROR / 0 SKIP | **366 PASS / 0 FAIL / 0 ERROR / 0 SKIP** | Đạt **100% PASS** trên Docker PostGIS độc lập. |

---

## 4. Báo cáo Code Coverage

### 4.1. Frontend (`Vitest + @vitest/coverage-v8`)
- **Statements**: **45.50%**
- **Branches**: **66.71%**
- **Functions**: **57.56%**
- **Lines**: **45.50%**
- Các module cốt lõi đạt coverage cao: `api/errorHandler.ts` (**94.91%**), `app/guards/*` (**93.22%**), `components/analytics/*` (**80.34%**), `bookings/utils/*` (**91.10%**), `auth/schemas/*` (**100%**), `bookings/schemas/*` (**100%**), `profile/pages/ProfilePage.tsx` (**87.54%**), `provider/pages/ProviderRevenuePage.tsx` (**93.79%**), `customer/pages/CustomerHomePage.tsx` (**93.02%**).

### 4.2. Backend (`JaCoCo 0.8.12`, đo sau khi 366/366 test PASS)
- **Instruction Coverage**: `14,725 / 17,047` (**86.38%**)
- **Branch Coverage**: `1,166 / 1,742` (**66.93%**)
- **Line Coverage**: `2,966 / 3,365` (**88.14%**)
- **Complexity Coverage**: `843 / 1,476` (**57.11%**)
- **Method Coverage**: `491 / 596` (**82.38%**)
- **Class Coverage**: `139 / 144` (**96.53%**)

---

## 5. Phân biệt rõ Môi trường Kiểm thử (Mock API vs Localhost vs Staging)

1. **Mock API (`admin-routing.spec.ts` + Vitest jsdom)**:
   - Dùng `page.route('**/api/**')` / `vi.mock` để kiểm thử logic UI, validation, guard route và GA4 Zero-PII không cần server thật.
2. **Localhost Full-Stack Độc lập (`scripts/run-final-e2e.mjs`)**:
   - Chạy Spring Boot JAR thật (`127.0.0.1:8089`) + Vite Preview thật (`localhost:4175`) + PostgreSQL/PostGIS Docker (`127.0.0.1:55433`) nạp `supabase-staging-init.sql` & `supabase-staging-seed.sql`.
   - Kiểm chứng thật toàn bộ HTTP cookie `HttpOnly`, JWT, WebSocket `/ws`, DB PostGIS, multi-tab sync, F5 reload và responsive Desktop/Mobile (`10/10 PASS`).
3. **Staging Online Đã Deploy (Vercel Preview + Render Staging + Supabase Staging)**:
   - Khi kiểm tra tự động `GET https://motofix-backend-staging.onrender.com/health`, kết nối bị timeout sau `10s` (service chưa được khởi tạo trên Render hoặc sử dụng URL Render Staging khác).
   - **Vì vậy chưa ghi nhận kết quả Staging Online tự động**; sau khi bạn hoàn tất tạo Render Staging + Vercel Preview (`develop`), chạy lệnh `-Mode Staging -StagingUrl` ở mục 8 để kiểm thử trực tiếp trên Staging thật.

---

## 6. Bảng Test Case Kiểm Thử Cuối (Chi Tiết)

| ID | Chức năng | Điều kiện tiên quyết | Bước thực hiện | Kết quả mong đợi | Kết quả thực tế | Trạng thái |
|---|---|---|---|---|---|---|
| **TC-01** | Kiểm tra tĩnh TypeScript, ESLint & Build | Source FE nhánh `develop` | Chạy `npm run typecheck`, `npm run lint`, `npm run build` | 0 lỗi TS, 0 lỗi ESLint, sinh bundle `dist/` | 0 lỗi TS, 0 lỗi ESLint, build xong trong `8.62s` | **PASS** |
| **TC-02** | Unit Test Frontend & GA4 Zero-PII | Chế độ `test` (jsdom) | Chạy `npx vitest run --maxWorkers=2 --coverage` | Toàn bộ 37 file / 129 test PASS | `37/37` file, `129/129` test PASS | **PASS** |
| **TC-03** | Chặn truy cập trái phép & RBAC Admin | Chưa đăng nhập / user không có role `ADMIN` | Truy cập `/admin`, `/admin/providers` | Redirect `/login`; user không có `ADMIN` bị chặn | Redirect `/login`, `admin-routing.spec.ts` `2/2` PASS | **PASS** |
| **TC-04** | Đăng nhập Customer & Kết nối WebSocket | Tài khoản `customer@staging.motofix.test` | Mở `/login`, đăng nhập, kiểm tra frame `/ws` | Vào `/customer`, WebSocket kết nối thành công | URL `/customer`, `ws=true` | **PASS** |
| **TC-05** | Duy trì phiên sau F5 & Refresh Token | Đã đăng nhập Customer | Nhấn `F5` reload trang `/customer` | Tự refresh access token qua cookie `HttpOnly`, giữ nguyên phiên | Giữ nguyên `/customer` | **PASS** |
| **TC-06** | Đồng bộ phiên đa tab (Multi-tab sync) | Tab 1 đã đăng nhập | Mở Tab 2 vào `/` | Tab 2 tự nhận phiên và chuyển hướng `/customer` | Tab 2 vào `/customer` | **PASS** |
| **TC-07** | Quản lý phương tiện khách hàng | Customer có xe seed `Honda Air Blade 125` | Mở `/customer/vehicles` | Hiển thị đúng xe trong DB Staging seed | Hiển thị `Air Blade 125` | **PASS** |
| **TC-08** | Responsive Mobile Customer & GPS (`/customer/rescue`) | Viewport `390x844`, cấp quyền Geolocation | Mở `/customer` và `/customer/rescue` | Giao diện gọn, không tràn khung, sẵn sàng chọn vị trí GPS | Render chuẩn Mobile (ảnh `03`, `04`) | **PASS** |
| **TC-09** | Luồng Provider (Desktop `1440x900` & Mobile `390x844`) | Tài khoản `provider@staging.motofix.test` | Đăng nhập và kiểm tra `/provider` ở 2 kích thước | Vào `/provider`, hiển thị bảng điều khiển thợ ở cả PC & Mobile | URL `/provider`, render chuẩn (ảnh `05`, `06`) | **PASS** |
| **TC-10** | Luồng Admin Dashboard | Tài khoản `admin@staging.motofix.test` | Đăng nhập và kiểm tra `/admin` | Vào `/admin`, hiển thị giao diện quản trị | URL `/admin` (ảnh `07`) | **PASS** |
| **TC-11** | Backend Auth, JWT, Refresh Token & Postgres Concurrency | Container `postgis/postgis:16-3.4` + `supabase-staging-init.sql` | Chạy `AuthAndUserWorkflowTests`, `RefreshTokenPostgresTests`, `RefreshTokenHttpTests`, `RefreshTokenServiceTests`, `RefreshTokenStompTests` | Toàn bộ PASS, không race condition refresh | `74/74` PASS | **PASS** |
| **TC-12** | Backend Booking, Quote, Payment, Review, Chat & Tracking | Container PostGIS tạm + `ddl-auto=validate` | Chạy toàn bộ các suite `BE06..BE09`, `Booking*`, `Quote*`, `Offer*`, `Mapbox*`, `Provider*`, `SystemTimezone*` | Tất cả PASS | `274/274` PASS | **PASS** |
| **TC-13** | Backend State Machine (`BE05`) & STOMP (`BE07`) | Schema `bookings.problem_description NOT NULL` | Chạy `BE05StateMachineAndQuoteVersionTests` (13) & `BE07RealStompIntegrationTests` (5) sau khi sửa fixture | Toàn bộ PASS không sửa nghiệp vụ hay nới DB | `18/18` PASS (tổng Backend `366/366` PASS) | **PASS** |

---

## 7. Ảnh minh chứng & Đường dẫn báo cáo cần mở để chụp ảnh

- **Báo cáo Vitest Coverage (HTML)**: `d:\IE104-DoAn\MotoFIX-Frontend\coverage\index.html`
- **Báo cáo JaCoCo Coverage (HTML)**: `d:\IE104-DoAn\IE104-InternetVaCongNgheWeb-Backend\target\site\jacoco\index.html`
- **Thư mục ảnh minh chứng Playwright E2E (`docs/final-testing/evidence/`)**:
  - [01-login-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/01-login-desktop.png)
  - [02-customer-home-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/02-customer-home-desktop.png)
  - [03-customer-home-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/03-customer-home-mobile.png)
  - [04-customer-rescue-gps-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/04-customer-rescue-gps-mobile.png)
  - [05-provider-home-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/05-provider-home-desktop.png)
  - [06-provider-home-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/06-provider-home-mobile.png)
  - [07-admin-dashboard-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/07-admin-dashboard-desktop.png)

---

## 8. Lệnh PowerShell tự chạy lại toàn bộ để chụp ảnh minh chứng

*(Yêu cầu: đã mở Docker Desktop trước khi chạy `Backend`, `E2E` hoặc `All`.)*

```powershell
# 1. Chạy toàn bộ (Frontend + Backend 366 tests + JaCoCo + Local Full-Stack E2E)
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode All

# 2. Hoặc chạy từng phần riêng lẻ:
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Frontend
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Backend
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode E2E

# 3. Chạy E2E trực tiếp lên Staging Online (sau khi deploy Render Staging + Vercel Preview):
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Staging -StagingUrl "https://<your-vercel-preview-develop>.vercel.app"
```

---

## 9. Bảng Đánh Giá UAT (Dành cho người dùng thật điền khi nghiệm thu)

> *(Lưu ý: Bảng dưới đây để trống phần kết quả để người dùng thật trực tiếp trải nghiệm trên môi trường Staging/Production và điền đánh giá, không tự ý điền giả.)*

| Mã UAT | Vai trò | Kịch bản nghiệm thu | Người kiểm thử | Ngày test | Thiết bị / Trình duyệt | Đạt / Không đạt | Ghi chú thực tế |
|---|---|---|---|---|---|---|---|
| **UAT-01** | Khách hàng | Đăng ký tài khoản mới, đăng nhập và F5 tải lại trang vẫn giữ phiên | | | | | |
| **UAT-02** | Khách hàng | Thêm/sửa/xóa xe trong mục **Xe của tôi** | | | | | |
| **UAT-03** | Khách hàng | Định vị GPS / tìm địa chỉ và gửi yêu cầu cứu hộ kèm ảnh | | | | | |
| **UAT-04** | Khách hàng | Xem danh sách thợ đồng ý, chọn thợ và theo dõi vị trí thợ realtime | | | | | |
| **UAT-05** | Khách hàng | Xem báo giá chính thức / báo giá điều chỉnh, chấp nhận báo giá và chat với thợ | | | | | |
| **UAT-06** | Khách hàng | Xác nhận hoàn tất thanh toán, đánh giá 1–5 sao và xem lại trong mục **Lịch sử** | | | | | |
| **UAT-07** | Thợ sửa xe | Đăng ký hồ sơ thợ, bật trạng thái nhận đơn và nhận yêu cầu cứu hộ mới qua WebSocket | | | | | |
| **UAT-08** | Thợ sửa xe | Đồng ý yêu cầu, chuyển trạng thái **Đang đến** → **Đã đến** → **Khám xe** → **Lập báo giá** | | | | | |
| **UAT-09** | Thợ sửa xe | Hoàn thành sửa chữa, xác nhận nhận tiền và kiểm tra **Doanh thu** | | | | | |
| **UAT-10** | Quản trị viên | Đăng nhập `/admin`, xem chi tiết giấy tờ thợ (Signed URL) và **Duyệt / Từ chối** hồ sơ | | | | | |
| **UAT-11** | Chung | Bật/tắt **Quyền riêng tư & Phân tích** trong Tài khoản và kiểm tra giao diện Mobile/Desktop | | | | | |
