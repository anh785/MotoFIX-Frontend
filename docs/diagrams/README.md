# Sơ đồ Kiến trúc & Giao diện Frontend (`docs/diagrams/`)

Thư mục này dùng để lưu các sơ đồ phục vụ báo cáo đồ án và nghiệm thu cuối kỳ (định dạng `.png`, `.svg` hoặc `.drawio`).

## Danh sách sơ đồ đề xuất bổ sung

| STT | Tên tệp đề xuất | Nội dung mô tả | Trạng thái |
|---|---|---|---|
| 1 | `01-system-architecture.png` | Kiến trúc tổng thể: Browser (React SPA) ↔ Vercel ↔ Render (Spring Boot REST/STOMP) ↔ Supabase (PostgreSQL/PostGIS + Storage) & Mapbox | `[Cần bổ sung hình vẽ]` |
| 2 | `02-use-case-diagram.png` | Sơ đồ Use Case cho 3 tác nhân: Khách hàng, Thợ sửa xe, Quản trị viên | `[Cần bổ sung hình vẽ]` |
| 3 | `03-customer-rescue-ui-flow.png` | Luồng màn hình Khách hàng (Chọn vị trí GPS → Mô tả sự cố → Tìm thợ → Duyệt báo giá → Thanh toán → Đánh giá) | `[Cần bổ sung hình vẽ]` |
| 4 | `04-deployment-staging-prod.png` | Sơ đồ triển khai tách biệt Staging (`develop`) và Production (`main`) giữa 2 project Vercel, 2 service Render và 2 project Supabase | `[Cần bổ sung hình vẽ]` |
