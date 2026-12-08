# MotoFIX Frontend

Ứng dụng Frontend chính thức của hệ thống cứu hộ xe máy lưu động **MotoFix**, xây dựng bằng React 19 + TypeScript + Vite.

## Yêu cầu môi trường

- **Node.js**: 22 LTS hoặc 24 LTS (`npm` đi kèm)
- **Backend**: `IE104-InternetVaCongNgheWeb-Backend` (Spring Boot) chạy tại `http://localhost:8080` khi phát triển
- **Database & Storage**: Supabase (kết nối hoàn toàn qua Spring Boot Backend; Frontend không giữ service role key hoặc truy cập DB trực tiếp)

## Cài đặt & Cấu hình môi trường

```bash
npm install
cp .env.example .env
```

Vite tự động phân tách biến môi trường theo mode:

- `.env.development` (chỉ chứa default không nhạy cảm cho `npm run dev`): `VITE_PROVIDER_LOCATION_MAX_ACCURACY_M=1000`.
- `.env.production` (chỉ chứa default không nhạy cảm cho `npm run build`): `VITE_API_BASE_URL=/api`, `VITE_WS_URL=/ws`, `VITE_API_TIMEOUT_MS=15000`, `VITE_MAPBOX_GEOCODING_PERMANENT=false`, `VITE_PROVIDER_LOCATION_MAX_ACCURACY_M=100`.
- `.env` / `.env.*.local` (bị ignore bởi Git): dùng để khai báo `VITE_MAPBOX_ACCESS_TOKEN` cục bộ. **Không** đặt `VITE_PROVIDER_LOCATION_MAX_ACCURACY_M=1000` vào `.env` để tránh ghi đè ngưỡng `100m` của production build.

Chi tiết các biến môi trường:

| Biến                                         | Dev mặc định            | Production mặc định | Ghi chú                                                                                              |
| -------------------------------------------- | ----------------------- | ------------------- | ---------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL`                          | `/api`                  | `/api`              | Same-origin qua proxy (`localhost:8080` ở dev, Nginx ở prod)                                         |
| `VITE_API_TIMEOUT_MS`                        | `15000`                 | `15000`             | Timeout request Axios (ms)                                                                           |
| `VITE_WS_URL`                                | `/ws`                   | `/ws`               | Tự động nâng cấp thành `wss://<host>/ws` trên HTTPS                                                  |
| `VITE_API_PROXY_TARGET`                      | `http://localhost:8080` | —                   | Chỉ dùng cho `vite dev` và `vite preview`                                                            |
| `VITE_WS_PROXY_TARGET`                       | `http://localhost:8080` | —                   | Chỉ dùng cho `vite dev` và `vite preview`                                                            |
| `VITE_MAPBOX_ACCESS_TOKEN`                   | `pk.*`                  | `pk.*`              | **Chỉ dùng public token `pk.*`**, giới hạn Allowed URLs trên Mapbox Dashboard                        |
| `VITE_MAPBOX_GEOCODING_PERMANENT`            | `false`                 | `false`             | Temporary Geocoding (`100.000` req/tháng miễn phí). `permanent=true` yêu cầu gói trả phí trên Mapbox |
| `VITE_PROVIDER_LOCATION_MAX_ACCURACY_M`      | `1000`                  | `100`               | Khớp cấu hình `PROVIDER_LOCATION_MAX_ACCURACY_M` ở Backend                                           |
| `VITE_SUPPORT_HOTLINE` / `EMAIL` / `ADDRESS` | —                       | —                   | Thông tin hỗ trợ công khai hiển thị ở footer                                                         |
| `VITE_GA_MEASUREMENT_ID`                     | `""`                    | `G-...`             | Google Analytics 4 Measurement ID (tùy chọn; tự động tắt ở localhost, test và staging)               |
| `VITE_GA_ENABLE_IN_DEV`                      | `false`                 | `false`             | Chỉ bật `true` khi cần test GA4 DebugView trên môi trường local                                      |
| `VITE_GA_DEBUG`                              | `false`                 | `false`             | Bật `true` để gắn `debug_mode=true` gửi vào GA4 DebugView                                            |
| `VITE_GA_ALLOWED_HOSTS`                      | `""`                    | `""`                | Danh sách domain production cho phép gửi GA4 (phân tách dấu phẩy, tùy chọn)                          |

## Lệnh phát triển, Build, Preview & Kiểm thử

```bash
# 1. Chạy development server (http://localhost:5173)
npm run dev

# 2. Kiểm tra chất lượng code
npm run typecheck
npm run lint
npm run format:check

# 3. Chạy unit & component tests (Vitest)
npm run test

# 4. Build production (sinh thư mục dist/, sourcemap=false)
npm run build

# 5. Chạy thử production build cục bộ có proxy /api và /ws tới Backend
npm run preview -- --port 4173 --strictPort

# 6. Chạy End-to-End tests (Playwright, cần Backend đang chạy)
npm run test:e2e

# Chạy E2E JWT expiry với Backend khởi động bằng JWT_EXPIRATION=15000
E2E_WS_EXPIRY=1 npx playwright test tests/e2e/phase04-ws-expiry.spec.ts tests/e2e/phase07-ws-expiry.spec.ts
```

## Kiến trúc triển khai Production

Khuyến nghị triển khai **same-origin reverse proxy** (xem mẫu đầy đủ tại `deploy/nginx.conf.example`):

```text
Browser
   ↓ HTTPS / WSS
Reverse Proxy (Nginx / Caddy / Ingress)
   ├── /*     → Static SPA dist/ (SPA fallback /index.html + cache immutable cho /assets/)
   ├── /api/* → Spring Boot (:8080)
   └── /ws    → Spring Boot WebSocket (:8080, Upgrade + Connection: upgrade, timeout >= 3600s)
                  ↓
             Supabase (PostgreSQL + Private/Public Storage)
```

### Lưu ý bảo mật & vận hành

- **Cookie & CORS**:
  - Với kiến trúc **same-origin**, cấu hình mặc định của Backend (`auth.refresh.cookie.secure=true`, `SameSite=Lax`, `HttpOnly`, header CSRF `X-MotoFix-CSRF: 1`) hoạt động trực tiếp mà không cần nới lỏng CORS cross-site.
  - Nếu triển khai Frontend và Backend khác domain, bắt buộc cấu hình Backend `AUTH_CORS_ALLOWED_ORIGINS=<https://frontend-domain>`, `AUTH_REFRESH_COOKIE_SECURE=true`, và `AUTH_REFRESH_COOKIE_SAME_SITE=None` để trình duyệt gửi được cookie `motofix_refresh` cho `/api/auth/refresh`.
- **Source maps**: `vite.config.ts` đặt `build.sourcemap = false` để không lộ mã nguồn TypeScript trên môi trường production.
- **Giấy tờ xác minh thợ**: Mọi giấy tờ (`provider-documents/...`) tải qua `POST /api/providers/documents` và xem qua Signed URL ngắn hạn theo yêu cầu; không lưu vào `localStorage`/`sessionStorage`, không tự động tải URL ngoài chưa xác minh.
- **Mapbox Geocoding**: Giữ `VITE_MAPBOX_GEOCODING_PERMANENT=false` trừ khi tài khoản Mapbox đã bật quyền Permanent Geocoding (tránh lỗi `429 RATE_LIMIT_EXCEEDED` và vi phạm điều khoản lưu trữ kết quả Temporary Geocoding).
- **Google Analytics 4 (GA4)**:
  - Quản lý Measurement ID qua `VITE_GA_MEASUREMENT_ID` và nạp `gtag.js` động sau khi người dùng đồng ý qua banner quyền riêng tư (có thể bật/tắt lại trong mục **Tài khoản -> Quyền riêng tư & Phân tích**).
  - Tự động chặn gửi dữ liệu trên `localhost`, `127.0.0.1`, môi trường `test`, và các domain `staging` / `preview` trừ khi bật `VITE_GA_ENABLE_IN_DEV=true`.
  - Áp dụng bộ lọc Zero-PII: không gửi email, số điện thoại, GPS, địa chỉ, biển số xe, mật khẩu, JWT hay nội dung bình luận; URL chứa UUID/ID được chuẩn hóa thành `:id`.
  - Theo dõi các sự kiện: `page_view`, `sign_up`, `login`, `search`, `booking_created`, `provider_selected`, `quote_accepted`, `booking_completed`, `payment_completed`, `review_submitted`, `app_error`.
  - Để kiểm tra cục bộ với GA4 DebugView: đặt `VITE_GA_MEASUREMENT_ID=G-...`, `VITE_GA_ENABLE_IN_DEV=true`, `VITE_GA_DEBUG=true` trong `.env.local`, đồng ý trên banner quyền riêng tư và mở **Admin -> DebugView** trên Google Analytics.

## Cập nhật phiên bản & Rollback

1. Build bản mới và kiểm tra smoke:
   ```bash
   npm ci && npm run typecheck && npm run lint && npm run test && npm run build
   ```
2. Lưu bản phát hành theo thư mục phiên bản (ví dụ `/var/www/motofix/releases/<tag>/dist`) và trỏ symlink `/var/www/motofix/current -> releases/<tag>`.
3. Reload Nginx (`nginx -t && systemctl reload nginx`). Do `index.html` có `Cache-Control: no-cache`, người dùng tải ngay bundle hash mới nhất.
4. **Rollback khẩn cấp**: trỏ symlink `/var/www/motofix/current` về thư mục release ổn định trước đó và chạy `systemctl reload nginx`.

## Môi trường Staging (`develop`), Vercel Preview & CI/CD

- **Quy trình nhánh**:
  - `develop` → triển khai **Staging** (Vercel Preview + Render Staging + Supabase Staging).
  - `main` → triển khai **Production** (Vercel Production + Render Production + Supabase Production).
- **Tách API/WebSocket khỏi `vercel.json`**:
  - `vercel.json` không còn hardcode rewrite `/api/*` về Backend Production; chỉ giữ SPA fallback và cache headers.
  - Cấu hình `VITE_API_BASE_URL` và `VITE_WS_URL` riêng cho **Production** và **Preview (`develop`)** trong Vercel Project Settings (tham khảo `.env.staging.example`).
- **Bảo vệ GA4 trên Staging**:
  - Để trống `VITE_GA_MEASUREMENT_ID` trên Vercel Preview; đồng thời `src/services/analytics.ts` tự chặn các domain `staging`, `preview`, `dev`, `test` và URL preview có `-git-`.
- **GitHub Actions CI**:
  - Workflow `.github/workflows/ci.yml` tự động chạy `npm ci`, `npm run typecheck`, `npm run lint`, `npx vitest run --maxWorkers=2`, và `npm run build` khi `push` hoặc `pull_request` vào `main` và `develop`.
- Xem hướng dẫn đầy đủ cho cả FE/BE tại `IE104-InternetVaCongNgheWeb-Backend/docs/motofix/staging-and-cicd.md`.
