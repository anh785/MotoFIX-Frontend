# MotoFIX Frontend

Ứng dụng Frontend chính thức của hệ thống cứu hộ xe máy lưu động **MotoFix**, xây dựng bằng React + TypeScript + Vite.

## Yêu cầu môi trường

- **Node.js**: 22 LTS hoặc 24 LTS (`npm` đi kèm)
- **Backend**: `IE104-InternetVaCongNgheWeb-Backend` chạy tại `http://localhost:8080`
- **Database**: Supabase (kết nối qua Spring Boot Backend; Frontend không kết nối trực tiếp Supabase)

## Cài đặt

```bash
npm install
```

Sao chép file cấu hình mẫu:

```bash
cp .env.example .env
```

Các biến môi trường mặc định:

- `VITE_API_BASE_URL=/api`
- `VITE_API_TIMEOUT_MS=15000`
- `VITE_WS_URL=/ws`
- `VITE_API_PROXY_TARGET=http://localhost:8080`
- `VITE_WS_PROXY_TARGET=http://localhost:8080`
- `VITE_MAPBOX_ACCESS_TOKEN=` (chỉ dùng **public token `pk.*`** dành riêng cho Frontend; khuyến nghị giới hạn domain URL trong Mapbox Dashboard, tuyệt đối không đưa `sk.*` xuống Frontend).
- `VITE_MAPBOX_GEOCODING_PERMANENT=false` (mặc định dùng Temporary Geocoding `permanent=false` cho autocomplete tìm kiếm — miễn phí 100.000 lượt/tháng; theo điều khoản Mapbox, lưu trữ vĩnh viễn kết quả geocoding vào database yêu cầu `permanent=true` trả phí ~\$5/1.000 lượt và tài khoản phải bật Permanent Geocoding, nếu không API sẽ trả `HTTP 429 RATE_LIMIT_EXCEEDED`).

> Lưu ý: Khi chạy Spring Boot Backend bằng `./mvnw spring-boot:run` hoặc với `SPRING_PROFILES_ACTIVE=dev`, Backend tự động cấu hình CORS cho `http://localhost:5173` và cookie phù hợp với HTTP local. Production vẫn giữ HTTPS + Secure Cookie mặc định.

## Các lệnh thường dùng

```bash
# Chạy dev server (http://localhost:5173)
npm run dev

# Kiểm tra TypeScript (strict mode)
npm run typecheck

# Kiểm tra ESLint
npm run lint

# Kiểm tra format Prettier
npm run format:check

# Chạy unit test & component test (Vitest)
npm run test

# Chạy End-to-End test (Playwright)
npm run test:e2e

# Build production
npm run build
```
