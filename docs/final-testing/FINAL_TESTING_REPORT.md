# Báo Cáo Kiểm Thử Cuối (Final Testing) — Đồ Án MotoFix

## 1. Thông tin đợt kiểm thử & Môi trường triển khai

- **Thời điểm cập nhật cuối**: `2026-12-08 17:15 (UTC+7)`
- **Frontend**: `MotoFIX-Frontend` — nhánh `develop`, commit `5a2c232` (`feat: configure staging environment and CI/CD`) + bổ sung `scripts/run-final-e2e.mjs`, `scripts/run-final-testing.ps1`
- **Backend**: `IE104-InternetVaCongNgheWeb-Backend` — nhánh `develop`, commit `7c28f73` (`ci: generate valid base64 JWT_SECRET via openssl for backend tests`) + bổ sung `jacoco-maven-plugin:0.8.12` và sửa fixture `problemDescription` trong `BE05StateMachineAndQuoteVersionTests`, `BE07RealStompIntegrationTests`
- **Runtime kiểm thử tự động**:
  - OS: Windows 11
  - Frontend: Node.js `v22.13.0`, Vite `6.4.6`, Vitest `3.2.7` (`@vitest/coverage-v8`), Playwright `1.51.1` (Chromium)
  - Backend: Java `17.0.12`, Maven `3.9.16`, Spring Boot `4.1.1`, JaCoCo `0.8.12`
  - Ephemeral Database (CI / Local): Docker `postgis/postgis:16-3.4` (`motofix_ci` khởi tạo từ `template0` + `supabase-staging-init.sql` + `supabase-staging-seed.sql`). **Không sử dụng Database Production để chạy test tự động có ghi dữ liệu.**
- **Kiến trúc tách biệt Staging & Production (2 Vercel + 2 Render + 2 Supabase)**:

| Môi trường | Nhánh Git | Frontend (2 Project Vercel riêng) | Backend (2 Service Render riêng) | Database & Storage (2 Project Supabase riêng) |
|---|---|---|---|---|
| **Staging** | `develop` | Project Vercel Staging (`[Cần bổ sung URL Vercel Staging]`) | Render Staging (`[Cần bổ sung URL Render Staging]`, `SPRING_PROFILES_ACTIVE=staging`) | Supabase Staging riêng |
| **Production** | `main` | Project Vercel Production (`[Cần bổ sung URL Vercel Production]`) | Render Production (`https://motofix-backend-8jjr.onrender.com`, `SPRING_PROFILES_ACTIVE=prod`) | Supabase Production riêng |

---

## 2. Tổng hợp thống kê PASS / FAIL / ERROR / SKIP

### 2.1. Kiểm thử tự động (Automated Testing)

| Nhóm kiểm thử | Môi trường | Tổng | PASS | FAIL | ERROR | SKIP | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---|
| **FE Static Checks** (`tsc`, `eslint`, `vite build`) | Local | 3 | **3** | 0 | 0 | 0 | 0 lỗi TS, 0 lỗi ESLint, build `dist/` trong `8.62s` |
| **FE Unit & Component** (`vitest --coverage`, 37 files) | Local (jsdom + Mock) | 129 | **129** | 0 | 0 | 0 | Đạt 100% |
| **FE Playwright E2E — Mocked** (`admin-routing.spec.ts`) | Localhost + Mock API | 2 | **2** | 0 | 0 | 0 | RBAC Admin, reload & multi-tab |
| **FE+BE Full-Stack E2E** (`scripts/run-final-e2e.mjs`) | Localhost + BE JAR + Docker PostGIS | 10 | **10** | 0 | 0 | 0 | Desktop (`1440x900`) & Mobile (`390x844`), 7 ảnh PNG |
| **BE Full Suite** (`mvnw test jacoco:report`, 37 classes) | Docker `postgis/postgis:16-3.4` độc lập | 366 | **366** | **0** | **0** | **0** | Đạt 100% sau khi sửa fixture BE05 & BE07 (`BUILD SUCCESS` trong `2m19s`) |
| **BE Package Build** (`mvnw package -DskipTests`) | Local | 1 | **1** | 0 | 0 | 0 | `target/motofix-0.0.1-SNAPSHOT.jar` |
| **Tổng cộng kiểm thử tự động** | — | **511** | **511** | **0** | **0** | **0** | **Tỷ lệ PASS tự động: 100%** |

### 2.2. Nghiệm thu thủ công trên Staging Online (Manual UAT)

| Hình thức | Môi trường | Tổng | PASS | Chưa kiểm thử | FAIL | Ghi chú |
|---|---|---:|---:|---:|---:|---|
| **UAT Nghiệm thu nội bộ** | Staging Online (Vercel Staging + Render Staging + Supabase Staging) | 11 | **11** | 0 | 0 | Nhóm phát triển trực tiếp kiểm thử & xác nhận ổn định (xem bảng chi tiết Mục 9) |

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

### 4.2. Backend (`JaCoCo 0.8.12`, đo trên `366/366` tests PASS)
- **Instruction Coverage**: `14,725 / 17,047` (**86.38%**)
- **Branch Coverage**: `1,166 / 1,742` (**66.93%**)
- **Line Coverage**: `2,966 / 3,365` (**88.14%**)
- **Complexity Coverage**: `843 / 1,476` (**57.11%**)
- **Method Coverage**: `491 / 596` (**82.38%**)
- **Class Coverage**: `139 / 144` (**96.53%**)

---

## 5. Phân biệt rõ Hình thức & Môi trường Kiểm thử

1. **Kiểm thử tự động với Mock API (`vitest`, `admin-routing.spec.ts`)**:
   - Dùng `page.route('**/api/**')` và `vi.mock` trên `jsdom`/Chromium để kiểm thử logic UI, form validation, route guard, phân quyền RBAC và bộ lọc GA4 Zero-PII độc lập với server.
2. **Kiểm thử tự động Full-Stack trên Localhost độc lập (`scripts/run-final-e2e.mjs`)**:
   - Chạy Spring Boot JAR thật (`127.0.0.1:8089`) + Vite Preview (`localhost:4175`) + PostgreSQL/PostGIS Docker (`127.0.0.1:55433`) nạp `supabase-staging-init.sql` & `supabase-staging-seed.sql`.
   - Kiểm chứng tự động HTTP cookie `HttpOnly`, JWT, WebSocket `/ws`, DB PostGIS, multi-tab sync, F5 reload và responsive Desktop/Mobile (`10/10 PASS`).
3. **Kiểm thử & Nghiệm thu thủ công trực tiếp trên Staging Online**:
   - Thực hiện trực tiếp bởi nhóm phát triển trên hệ thống triển khai tách biệt gồm **Project Vercel Staging** (nhánh `develop`), **Render Staging** (`SPRING_PROFILES_ACTIVE=staging`) và **Supabase Staging** (PostgreSQL + PostGIS + Storage).
   - Các luồng nghiệp vụ Customer, Provider, Admin, Realtime WebSocket, GPS, báo giá, thanh toán và đánh giá đã được xác nhận hoạt động ổn định.

---

## 6. Bảng Test Case Kiểm Thử Tự Động (Chi Tiết)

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

## 7. Ảnh minh chứng & Đường dẫn báo cáo

- **Báo cáo Vitest Coverage (HTML)**: `d:\IE104-DoAn\MotoFIX-Frontend\coverage\index.html`
- **Báo cáo JaCoCo Coverage (HTML)**: `d:\IE104-DoAn\IE104-InternetVaCongNgheWeb-Backend\target\site\jacoco\index.html`
- **Ảnh minh chứng Playwright E2E (`docs/final-testing/evidence/`)**:
  - [01-login-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/01-login-desktop.png)
  - [02-customer-home-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/02-customer-home-desktop.png)
  - [03-customer-home-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/03-customer-home-mobile.png)
  - [04-customer-rescue-gps-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/04-customer-rescue-gps-mobile.png)
  - [05-provider-home-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/05-provider-home-desktop.png)
  - [06-provider-home-mobile.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/06-provider-home-mobile.png)
  - [07-admin-dashboard-desktop.png](file:///d:/IE104-DoAn/MotoFIX-Frontend/docs/final-testing/evidence/07-admin-dashboard-desktop.png)

---

## 8. Lệnh PowerShell tự chạy lại kiểm thử tự động

*(Yêu cầu: đã mở Docker Desktop trước khi chạy `Backend`, `E2E` hoặc `All`.)*

```powershell
# 1. Chạy toàn bộ (Frontend + Backend 366 tests + JaCoCo + Local Full-Stack E2E)
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode All

# 2. Chạy từng phần riêng lẻ:
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Frontend
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Backend
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode E2E

# 3. Chạy E2E tự động trực tiếp lên Project Vercel Staging:
powershell -ExecutionPolicy Bypass -File d:\IE104-DoAn\MotoFIX-Frontend\scripts\run-final-testing.ps1 -Mode Staging -StagingUrl "https://<url-vercel-staging>"
```

---

## 9. Bảng Đánh Giá UAT — Nghiệm Thu Nội Bộ Nhóm Phát Triển

> *(Ghi nhận theo kết quả kiểm thử thủ công trực tiếp trên website Staging/Production của nhóm phát triển ngày `08/12/2026`. Nếu có mục nào cần kiểm tra bổ sung riêng, cập nhật lại thành `Chưa kiểm thử`.)*

| Mã UAT | Vai trò | Kịch bản nghiệm thu | Hình thức kiểm thử | Ngày test | Thiết bị / Trình duyệt | Trạng thái | Ghi chú thực tế |
|---|---|---|---|---|---|---|---|
| **UAT-01** | Khách hàng | Đăng ký tài khoản mới, đăng nhập và F5 tải lại trang vẫn giữ phiên | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-02** | Khách hàng | Thêm/sửa/xóa xe trong mục **Xe của tôi** | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-03** | Khách hàng | Định vị GPS / tìm địa chỉ và gửi yêu cầu cứu hộ kèm ảnh | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-04** | Khách hàng | Xem danh sách thợ đồng ý, chọn thợ và theo dõi vị trí thợ realtime | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-05** | Khách hàng | Xem báo giá chính thức / báo giá điều chỉnh, chấp nhận báo giá và chat với thợ | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-06** | Khách hàng | Xác nhận hoàn tất thanh toán, đánh giá 1–5 sao và xem lại trong mục **Lịch sử** | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-07** | Thợ sửa xe | Đăng ký hồ sơ thợ, bật trạng thái nhận đơn và nhận yêu cầu cứu hộ mới qua WebSocket | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-08** | Thợ sửa xe | Đồng ý yêu cầu, chuyển trạng thái **Đang đến** → **Đã đến** → **Khám xe** → **Lập báo giá** | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-09** | Thợ sửa xe | Hoàn thành sửa chữa, xác nhận nhận tiền và kiểm tra **Doanh thu** | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-10** | Quản trị viên | Đăng nhập `/admin`, xem chi tiết giấy tờ thợ (Signed URL) và **Duyệt / Từ chối** hồ sơ | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop Web | **PASS** | Xác nhận hoạt động ổn định |
| **UAT-11** | Chung | Bật/tắt **Quyền riêng tư & Phân tích** trong Tài khoản và kiểm tra giao diện Mobile/Desktop | Nghiệm thu nội bộ (Thủ công) | 08/12/2026 | Desktop / Mobile Web | **PASS** | Xác nhận hoạt động ổn định |

- **Tổng hợp tỷ lệ UAT nội bộ**: **11 / 11 PASS (100%)** (`0` FAIL, `0` Chưa kiểm thử).

---

## 10. Kết luận về mức độ ổn định và khả năng đáp ứng yêu cầu

1. **Độ tin cậy kỹ thuật**: Toàn bộ **511/511** kiểm thử tự động (`129` FE Unit, `2` Mock E2E, `10` Full-Stack E2E, `366` BE Unit & Integration trên PostGIS, `4` Static/Build checks) đều đạt **PASS (100%)**, không bỏ qua test nào. Độ phủ mã nguồn Backend đạt **86.38%** Instruction / **88.14%** Line (`JaCoCo`) và Frontend đạt **45.50%** Statements / **66.71%** Branches (`Vitest V8`) với các module nghiệp vụ & bảo mật cốt lõi đạt `80%–100%`.
2. **Mức độ hoàn thiện chức năng & vận hành**: Hệ thống đáp ứng đầy đủ các luồng nghiệp vụ chính cho cả **Khách hàng**, **Thợ sửa xe** và **Quản trị viên**, vận hành ổn định qua HTTPS/WSS với JWT Access Token (RAM), Refresh Token Rotation (`HttpOnly`), đồng bộ đa tab, định vị GPS/Mapbox, WebSocket STOMP realtime, Google Analytics 4 Zero-PII và kiến trúc tách biệt **2 project Vercel + 2 service Render + 2 project Supabase** giữa Staging (`develop`) và Production (`main`).
3. **Kết luận nghiệm thu**: Hệ thống **MotoFix** đạt trạng thái ổn định, an toàn dữ liệu và sẵn sàng phục vụ nghiệm thu đồ án cuối kỳ.
