# ASM8 — Quản lý người dùng và phân quyền RBAC

## Phát triển local

1. Trong `asm8/backend`, chạy `npm ci` và sao chép `.env.example` thành `.env`.
2. Trỏ `MONGODB_URI` tới MongoDB local hoặc Atlas. Điền `JWT_SECRET` ngẫu nhiên và các mật khẩu seed riêng. Có thể sinh giá trị bằng `openssl rand -hex 32`. Mỗi mật khẩu seed phải có chữ hoa, số và ký tự đặc biệt.
3. Chạy `npm run seed` một lần, sau đó chạy `npm start`.
4. Từ thư mục gốc của repo, chạy `python3 -m http.server 5500` rồi mở `http://localhost:5500/asm8/`.

Seed tạo bốn vai trò hệ thống, một vai trò tùy chỉnh, tài khoản của sinh viên, bốn tài khoản dành cho giảng viên và dữ liệu demo. Chạy lại seed không ghi đè tài khoản đã tồn tại.

## Triển khai

- **MongoDB Atlas** — Dùng database `it4409_rbac` và tài khoản database giới hạn quyền trong database đó. Chạy seed từ một môi trường đã được cấp quyền kết nối.
- **Render** — Tạo một Node Web Service từ repo này, Root Directory là `asm8/backend`, Build Command là `npm ci`, Start Command là `npm start`, Health Check Path là `/health`. Cấu hình `MONGODB_URI`, `JWT_SECRET`, `ACCESS_TOKEN_TTL=3600` và `CORS_ORIGINS=https://sonsocoding.duckdns.org`. Giữ một instance vì các thao tác bảo vệ super-admin cuối cùng và vai trò đang dùng được tuần tự hóa trong tiến trình Node.
- **GitHub Pages** — Đổi `API_BASE` trong `config.js` thành URL HTTPS của backend với hậu tố `/api/v1`, rồi publish thư mục `asm8/` theo cấu hình Pages của repo.

## Postman

Nhập [collection ASM8 RBAC](postman/asm8-rbac.postman_collection.json) vào Postman. Tạo environment, điền `baseUrl`, email nếu khác mẫu, và bốn mật khẩu riêng. Chạy cả collection theo thứ tự bằng Collection Runner. T15 dùng tài khoản tạm riêng để việc gỡ quyền không ảnh hưởng tài khoản giảng viên. Collection dọn vai trò tạm và xóa mềm người dùng kiểm thử theo quy tắc của API.
