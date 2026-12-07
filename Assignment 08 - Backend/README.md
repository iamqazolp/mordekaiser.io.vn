# Assignment 08 - Backend: Ex3. Fullstack RBAC

Ứng dụng Web Fullstack **Quản lý Người dùng & Phân quyền theo vai trò (RBAC)** cho học phần **IT4409 – Công nghệ Web và Dịch vụ trực tuyến (2026.1)**.

- **Sinh viên**: Nguyễn Đăng Quân – MSSV: `20235406`
- **Email**: `quan.nd235406@sis.hust.edu.vn`
- **Demo Online**: [https://mordekaiser-io-vn.vercel.app/rbac](https://mordekaiser-io-vn.vercel.app/rbac)
- **API Base (Online)**: `https://mordekaiser-io-vn.vercel.app/api/v1`

## Cấu trúc thư mục

```
Assignment 08 - Backend/
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── app.js                  # Khởi tạo Express app, CORS whitelist, routes, error handler
│   ├── server.js               # Kết nối MongoDB và khởi chạy HTTP server
│   ├── seed.js                 # Seed 10 quyền, 5 vai trò (4 hệ thống + 1 tùy chỉnh), 13 người dùng
│   ├── models/
│   │   ├── Permission.js
│   │   ├── Role.js
│   │   └── User.js
│   ├── middleware/
│   │   └── auth.js             # authenticate (JWT + tra quyền từ CSDL mỗi request), requirePermission
│   ├── routes/
│   │   ├── auth.js             # POST /auth/tokens, GET /me
│   │   ├── users.js            # CRUD người dùng (xóa mềm), gán/gỡ vai trò
│   │   ├── roles.js            # CRUD vai trò, thay toàn bộ bộ quyền
│   │   └── permissions.js      # GET /permissions
│   └── utils/
│       ├── http.js             # fail(), detail(), allow-list, paging, sort, view helpers
│       └── rbac.js             # missingPermissions(), isLastSuperAdmin()
├── frontend/
│   └── index.html              # React 18 CDN + Axios CDN + Responsive UI theo quyền
├── postman/
│   └── IT4409_RBAC_T01_T24.postman_collection.json
├── screenshots/                # Ảnh chụp giao diện theo các vai trò
└── Ex3-RBAC-20235406-NguyenDangQuan.docx
```

## Tài khoản mẫu sau khi seed

| Vai trò | Họ tên | Email | Mật khẩu |
|---|---|---|---|
| `super-admin` | Nguyễn Đăng Quân | `quan.nd235406@sis.hust.edu.vn` | `Admin@2026` |
| `user-manager` | Nguyễn Quốc Anh | `anh.nq235263@sis.hust.edu.vn` | `Manager@2026` |
| `auditor` | Vũ Đức Dương | `duong.vd235313@sis.hust.edu.vn` | `Auditor@2026` |
| `tro-giang` (tùy chỉnh) | Trần Ngọc Huyền | `huyen.tn235347@sis.hust.edu.vn` | `Member@2026` |
| `member` | Nguyễn Hoàng Long | `long.nh235367@sis.hust.edu.vn` | `Member@2026` |
| `member` (`locked`) | Đinh Minh Chiến | `chien.dm235278@sis.hust.edu.vn` | `Member@2026` |

## Hướng dẫn chạy Local

### 1. Backend
```bash
cd "Assignment 08 - Backend/backend"
npm install
cp .env.example .env
# Điền MONGODB_URI (MongoDB Atlas, dbname it4409_rbac) và JWT_SECRET vào .env
npm run seed
npm start
```
Backend lắng nghe tại `http://localhost:3001/api/v1`.

### 2. Frontend
Mở `Assignment 08 - Backend/frontend/index.html` bằng VS Code Live Server (`http://127.0.0.1:5500`) hoặc bất kỳ static HTTP server nào (không mở trực tiếp qua `file://`).

### 3. Kiểm thử Postman (T01–T24)
Import file `postman/IT4409_RBAC_T01_T24.postman_collection.json` vào Postman, đặt biến `baseUrl` (`http://localhost:3001/api/v1` hoặc `https://mordekaiser-io-vn.vercel.app/api/v1`) và chạy Collection Runner.
