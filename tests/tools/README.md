# MotoFix E2E Fixture Tool

`FixtureTool.java` chuẩn bị và dọn dẹp dữ liệu kiểm thử E2E (`e2e.*@motofix.test`) khi chạy Playwright với Backend Spring Boot và Supabase thật.

## Nguyên tắc bảo mật

- Không lưu mật khẩu production, token, `SUPABASE_KEY`, hoặc `DB_PASSWORD` trong mã nguồn.
- Công cụ đọc `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_KEY` trực tiếp từ file `.env` của Backend (qua biến môi trường `MOTOFIX_BACKEND_ENV` hoặc mặc định `../IE104-InternetVaCongNgheWeb-Backend/.env`).

## Cách dùng

```powershell
$pg = "$env:USERPROFILE\.m2\repository\org\postgresql\postgresql\42.7.13\postgresql-42.7.13.jar"
$tool = "tests\tools\FixtureTool.java"

# Tạo bộ tài khoản E2E sạch (CUSTOMER, PROVIDER, ADMIN, DUAL)
java -Djava.net.preferIPv4Stack=true -cp $pg $tool setup

# Duyệt / từ chối hồ sơ thợ qua API Admin thật
java -Djava.net.preferIPv4Stack=true -cp $pg $tool approve-provider e2e.customer.phase1@motofix.test
java -Djava.net.preferIPv4Stack=true -cp $pg $tool reject-provider e2e.customer.phase1@motofix.test "Ảnh giấy tờ bị mờ"

# Liệt kê và dọn dẹp media + fixture sau khi test
java -Djava.net.preferIPv4Stack=true -cp $pg $tool list-fixture-media
java -Djava.net.preferIPv4Stack=true -cp $pg $tool delete-storage-objects booking-images <object1.png>
java -Djava.net.preferIPv4Stack=true -cp $pg $tool cleanup
```
