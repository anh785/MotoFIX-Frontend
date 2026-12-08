# MotoFIX Frontend

Ứng dụng web (SPA) chính thức của hệ thống **MotoFix — Nền tảng gọi cứu hộ & sửa chữa xe máy lưu động theo thời gian thực**, được xây dựng bằng **React 19 + TypeScript + Vite**.

---

## 1. Giới thiệu & Chức năng chính

**Mục tiêu:** Kết nối nhanh chóng người đi xe máy gặp sự cố trên đường với thợ sửa xe gần nhất theo vị trí GPS, minh bạch quy trình khám xe — báo giá — sửa chữa — thanh toán và đánh giá chất lượng.

### Chức năng theo 3 vai trò
- **Khách hàng (`CUSTOMER`)**:
  - Đăng ký, đăng nhập, quên/đặt lại mật khẩu qua email, quản lý hồ sơ cá nhân & phương tiện (**Xe của tôi**).
  - Chọn vị trí cứu hộ bằng GPS trình duyệt hoặc tìm kiếm/kéo thả ghim trên bản đồ **Mapbox**, tải ảnh/video sự cố.
  - Gửi yêu cầu cứu hộ theo bán kính mở rộng 3 vòng (`3 km` → `6 km` → `10 km`), xem danh sách thợ đồng ý kèm khoảng cách & ETA từ Mapbox, chọn thợ.
  - Theo dõi vị trí thợ realtime trên bản đồ (`PROVIDER_EN_ROUTE`), chat trực tiếp với thợ qua WebSocket STOMP, duyệt báo giá chính thức & báo giá điều chỉnh (`v1`, `v2`...), xem lịch sử đơn và đánh giá 1–5 sao (trong 168 giờ).
- **Thợ sửa xe (`PROVIDER`)**:
  - Đăng ký hồ sơ cơ sở, tải giấy tờ xác minh (CCCD & GPKD) lên kho riêng tư Supabase, cập nhật tọa độ & bán kính phục vụ.
  - Bật/tắt trạng thái sẵn sàng nhận đơn (yêu cầu GPS mới `<= 300s` và độ chính xác `<= 200m`), nhận offer mới realtime qua WebSocket.
  - Xác nhận **Đồng ý / Từ chối**, cập nhật trạng thái **Đang đến** → **Đã đến** → **Khám xe & Lập báo giá** → **Điều chỉnh / Rollback báo giá** → **Hoàn thành** → **Xác nhận thanh toán**, theo dõi thống kê **Doanh thu** và đánh giá khách hàng.
- **Quản trị viên (`ADMIN`)**:
  - Theo dõi Dashboard tổng quan và xét duyệt hồ sơ thợ chờ duyệt (`PENDING`) kèm xem giấy tờ qua **Signed URL** ngắn hạn (`120s`).
- **Bảo mật, Realtime & Phân tích**:
  - Lưu Access Token JWT trong bộ nhớ RAM (Zustand), duy trì phiên qua cookie `HttpOnly` (`motofix_refresh`) có rotation, đồng bộ đăng nhập/đăng xuất đa tab qua `BroadcastChannel`.
  - Tích hợp **Google Analytics 4 (GA4)** chuẩn Consent Mode v2, Zero-PII (không gửi email, SĐT, GPS, địa chỉ, biển số, token) và tự chặn môi trường `localhost` / `test` / `staging`.

---

## 2. Công nghệ & Cấu trúc thư mục

- **Core**: React `19.0.0`, TypeScript `5.8.2`, Vite `6.2.4`, React Router DOM `7.4.1`
- **State & Data**: TanStack React Query `5.71.1`, Zustand `5.0.3`, React Hook Form `7.55.0` + Zod `3.25.76`
- **Network & Realtime**: Axios `1.8.4`, `@stomp/stompjs` `7.1.1`, Mapbox GL JS `3.36.1`, Sonner `2.0.2`
- **Kiểm thử**: Vitest `3.1.1` + `@vitest/coverage-v8`, Testing Library, Playwright `1.51.1`

```text
MotoFIX-Frontend/
├── .github/workflows/ci.yml        # GitHub Actions CI (typecheck, lint, vitest, build)
├── docs/
│   ├── diagrams/                   # Thư mục lưu sơ đồ kiến trúc / UI / Use Case
│   └── final-testing/              # Báo cáo Final Testing & ảnh minh chứng E2E
├── scripts/
│   ├── run-final-e2e.mjs           # Script Playwright E2E Desktop & Mobile
│   └── run-final-testing.ps1       # Script chạy lại Unit/Integration/Coverage/E2E/Build
├── src/
│   ├── api/                        # httpClient (refresh lock, CSRF), errorHandler, queryClient
│   ├── app/                        # providers, router, guards (ProtectedRoute, RoleRoute...)
│   ├── components/                 # UI primitives, Mapbox map, Analytics banner/tracker
│   ├── config/                     # Cấu hình Mapbox & thông tin hỗ trợ
│   ├── features/                   # admin, auth, bookings, chat, customer, media, notifications, profile, provider, vehicles
│   ├── hooks/                      # useWebSocket, useDialogA11y
│   ├── layouts/                    # AppShell, AuthLayout, CustomerLayout, ProviderLayout, AdminLayout, FlowLayout
│   ├── services/                   # analytics.ts (GA4), wsClient.ts (STOMP), mapboxGeocoding.ts
│   ├── stores/                     # authStore.ts, analyticsConsentStore.ts
│   ├── types/ & utils/             # TypeScript contracts & helpers (timezone, roles, safeUrl)
└── tests/
    ├── unit/                       # 37 file unit & component test (Vitest)
    ├── e2e/                        # Playwright E2E specs (admin-routing, phase01..phase10)
    └── tools/                      # FixtureTool.java (hỗ trợ dữ liệu E2E)
```

---

## 3. Yêu cầu môi trường phát triển (Windows)

- **Node.js**: `22 LTS` (khuyến nghị, đi kèm `npm`)
- **Java & Docker** *(khi chạy kèm Backend / E2E cục bộ)*: JDK `17` và Docker Desktop
- **Trình duyệt**: Chromium (cài qua `npx playwright install chromium` nếu chạy E2E)

---

## 4. Cài đặt, Cấu hình ENV & Chạy Local (Windows PowerShell)

```powershell
# 1. Clone repository Frontend & Backend (cùng thư mục gốc)
git clone https://github.com/anh785/MotoFIX-Frontend.git
git clone https://github.com/qtrong0205/IE104-InternetVaCongNgheWeb-Backend.git

# 2. Cài đặt dependencies Frontend
cd MotoFIX-Frontend
npm ci

# 3. Tạo file .env từ mẫu (không commit .env lên Git)
Copy-Item .env.example .env

# 4. Chạy development server (http://localhost:5173)
npm run dev
```

### Biến môi trường chính (`.env.example`, `.env.staging.example`)

| Biến | Dev mặc định | Production | Staging (Vercel Preview) | Ghi chú |
|---|---|---|---|---|
| `VITE_API_BASE_URL` | `/api` | `https://motofix-backend-8jjr.onrender.com/api` *(hoặc `/api` qua proxy)* | `https://<render-staging>.onrender.com/api` | URL gốc REST API |
| `VITE_WS_URL` | `/ws` | `wss://motofix-backend-8jjr.onrender.com/ws` | `wss://<render-staging>.onrender.com/ws` | Endpoint WebSocket STOMP |
| `VITE_API_PROXY_TARGET` | `http://localhost:8080` | — | — | Chỉ dùng cho `vite dev` / `vite preview` |
| `VITE_MAPBOX_ACCESS_TOKEN` | `pk.*` | `pk.*` (scope Production) | `pk.*` (scope Staging) | **Chỉ dùng public token `pk.*`** |
| `VITE_MAPBOX_GEOCODING_PERMANENT` | `false` | `false` | `false` | Tránh lỗi `429` trên Free Tier |
| `VITE_PROVIDER_LOCATION_MAX_ACCURACY_M` | `1000` (`.env.development`) | `200` | `200` | Khớp `PROVIDER_LOCATION_MAX_ACCURACY_M` Backend |
| `VITE_GA_MEASUREMENT_ID` | `""` | `G-...` | **Để trống** | Chặn gửi Staging traffic vào GA4 Production |

> **Lưu ý:** Backend chạy tại `http://localhost:8080` cần cấu hình kết nối **Supabase**, **Storage** (`booking-images`, `booking-videos`, `provider-documents`), **Mapbox** và **SMTP** theo hướng dẫn trong [README Backend](../IE104-InternetVaCongNgheWeb-Backend/README.md).

---

## 5. Liên kết Hệ thống & Tài khoản Demo

### 5.1. Liên kết GitHub, Production & Staging

MotoFix tách biệt hoàn toàn **2 project Vercel** (Production gắn `main`, Staging gắn `develop`), **2 service Render** và **2 project Supabase** riêng biệt:

| Thành phần | Production (`main`) | Staging (`develop`) |
|---|---|---|
| **GitHub Frontend** | https://github.com/anh785/MotoFIX-Frontend (nhánh `main`) | https://github.com/anh785/MotoFIX-Frontend (nhánh `develop`) |
| **GitHub Backend** | https://github.com/qtrong0205/IE104-InternetVaCongNgheWeb-Backend (nhánh `main`) | https://github.com/qtrong0205/IE104-InternetVaCongNgheWeb-Backend (nhánh `develop`) |
| **Vercel Frontend** | `[Cần bổ sung URL Vercel Production]` | `[Cần bổ sung URL Vercel Staging]` |
| **Render Backend** | `https://motofix-backend-8jjr.onrender.com` | `[Cần bổ sung URL Render Staging]` |
| **Supabase Project** | Project Production riêng | Project Staging riêng (`supabase-staging-init.sql`) |

### 5.2. Bảng tài khoản Demo phục vụ nghiệm thu

| Vai trò | Môi trường | Email | Mật khẩu | Ghi chú |
|---|---|---|---|---|
| **Customer** | Staging (`develop`) | `customer@staging.motofix.test` | `Staging@123` | Khởi tạo từ `supabase-staging-seed.sql`, kèm xe mẫu |
| **Provider** | Staging (`develop`) | `provider@staging.motofix.test` | `Staging@123` | Hồ sơ đã `APPROVED`, sẵn sàng nhận đơn |
| **Admin** | Staging (`develop`) | `admin@staging.motofix.test` | `Staging@123` | Quản trị & duyệt hồ sơ thợ |
| **Customer / Provider / Admin** | Production (`main`) | `[Cần bổ sung tài khoản Production đã xác minh]` | `[Không lưu mật khẩu thật trên Git]` | Cung cấp riêng cho giảng viên nếu test trên Production |

---

## 6. Kiểm thử, Coverage, E2E & Build

```powershell
# Kiểm tra TypeScript & ESLint
npm run typecheck
npm run lint

# Chạy toàn bộ Unit & Component tests + đo V8 Code Coverage
npx vitest run --maxWorkers=2 --coverage

# Build Production (dist/, sourcemap=false)
npm run build

# Chạy toàn bộ quy trình Final Testing (FE + BE 366 tests + JaCoCo + Full-Stack E2E)
powershell -ExecutionPolicy Bypass -File scripts/run-final-testing.ps1 -Mode All

# Chạy E2E trực tiếp lên Staging Online (sau khi deploy)
powershell -ExecutionPolicy Bypass -File scripts/run-final-testing.ps1 -Mode Staging -StagingUrl "https://<your-vercel-staging-url>"
```

- **Báo cáo kiểm thử cuối & Bảng UAT**: [FINAL_TESTING_REPORT.md](docs/final-testing/FINAL_TESTING_REPORT.md)
- **Thư mục sơ đồ**: [docs/diagrams/README.md](docs/diagrams/README.md)

---

## 7. Quy trình GitHub Actions CI/CD, Nhánh & Release

- **CI Frontend** ([.github/workflows/ci.yml](.github/workflows/ci.yml)): Tự động chạy khi `push` hoặc `pull_request` vào `main` và `develop` (`npm ci` → `typecheck` → `lint` → `vitest run` → `vite build`).
- **Phân nhánh**: Phát triển trên `feature/*` → PR vào `develop` (kiểm thử **Staging**) → PR từ `develop` vào `main` (phát hành **Production**).
- **Release Tag**: Sau khi merge `develop` vào `main`, tạo tag `v1.0.0` (`git tag -a v1.0.0 -m "MotoFix v1.0.0"` && `git push origin v1.0.0`).
- Xem chi tiết triển khai, bảo vệ nhánh & xử lý sự cố tại repo Backend:
  - [staging-and-cicd.md](../IE104-InternetVaCongNgheWeb-Backend/docs/motofix/staging-and-cicd.md)
  - [troubleshooting.md](../IE104-InternetVaCongNgheWeb-Backend/docs/motofix/troubleshooting.md)
