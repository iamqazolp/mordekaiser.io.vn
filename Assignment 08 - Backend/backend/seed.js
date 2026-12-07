require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán / gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({
  code,
  resource: code.split(":")[0],
  action: code.split(":")[1],
  description,
}));

const ROLES = [
  {
    code: "super-admin",
    name: "Quản trị viên tối cao",
    description: "Toàn quyền quản trị hệ thống, người dùng và phân quyền",
    isSystem: true,
    permissions: PERMISSIONS.map((p) => p.code),
  },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    description: "Quản lý danh sách người dùng và gán vai trò trong phạm vi quyền",
    isSystem: true,
    permissions: [
      "users:read",
      "users:create",
      "users:update",
      "roles:read",
      "roles:assign",
      "permissions:read",
    ],
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    description: "Chỉ xem danh sách người dùng, vai trò và danh mục quyền",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  {
    code: "member",
    name: "Thành viên",
    description: "Người dùng thông thường, chỉ xem hồ sơ cá nhân",
    isSystem: true,
    permissions: [],
  },
  {
    code: "tro-giang",
    name: "Trợ giảng",
    description: "Vai trò tùy chỉnh hỗ trợ xem danh sách người dùng và vai trò",
    isSystem: false,
    permissions: ["users:read", "roles:read"],
  },
];

const USERS = [
  {
    email: "quan.nd235406@sis.hust.edu.vn",
    fullName: "Nguyễn Đăng Quân",
    phone: "+84912354060",
    password: "Admin@2026",
    roles: ["super-admin"],
    status: "active",
  },
  {
    email: "anh.nq235263@sis.hust.edu.vn",
    fullName: "Nguyễn Quốc Anh",
    phone: "+84912352631",
    password: "Manager@2026",
    roles: ["user-manager"],
    status: "active",
  },
  {
    email: "duong.vd235313@sis.hust.edu.vn",
    fullName: "Vũ Đức Dương",
    phone: "+84912353132",
    password: "Auditor@2026",
    roles: ["auditor"],
    status: "active",
  },
  {
    email: "huyen.tn235347@sis.hust.edu.vn",
    fullName: "Trần Ngọc Huyền",
    phone: "+84912353473",
    password: "Member@2026",
    roles: ["tro-giang"],
    status: "active",
  },
  {
    email: "long.nh235367@sis.hust.edu.vn",
    fullName: "Nguyễn Hoàng Long",
    phone: "+84912353674",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "manh.dt235372@sis.hust.edu.vn",
    fullName: "Dương Tiến Mạnh",
    phone: "+84912353725",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "minh.nh235377@sis.hust.edu.vn",
    fullName: "Ngô Hoàng Minh",
    phone: "+84912353776",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "trang.nguyen235441@sis.hust.edu.vn",
    fullName: "Nguyễn Thu Trang",
    phone: "+84912354417",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "bao.nguyen235268@sis.hust.edu.vn",
    fullName: "Nguyễn Ngọc Gia Bảo",
    phone: "+84912352688",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "thuy.ntt235436@sis.hust.edu.vn",
    fullName: "Nguyễn Thị Thanh Thúy",
    phone: "+84912354369",
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "hieu.nguyen235328@sis.hust.edu.vn",
    fullName: "Nguyễn Minh Hiếu",
    phone: null,
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "cuong.pd235288@sis.hust.edu.vn",
    fullName: "Phùng Đắc Cường",
    phone: null,
    password: "Member@2026",
    roles: ["member"],
    status: "active",
  },
  {
    email: "chien.dm235278@sis.hust.edu.vn",
    fullName: "Đinh Minh Chiến",
    phone: "+84912352780",
    password: "Member@2026",
    roles: ["member"],
    status: "locked",
  },
  {
    email: "gv.admin@sis.hust.edu.vn",
    fullName: "Giảng viên Kiểm thử (Admin)",
    phone: "+84900000001",
    password: "GvAdmin@2026",
    roles: ["super-admin"],
    status: "active",
  },
  {
    email: "gv.manager@sis.hust.edu.vn",
    fullName: "Giảng viên Kiểm thử (Manager)",
    phone: "+84900000002",
    password: "GvManager@2026",
    roles: ["user-manager"],
    status: "active",
  },
  {
    email: "gv.auditor@sis.hust.edu.vn",
    fullName: "Giảng viên Kiểm thử (Auditor)",
    phone: "+84900000003",
    password: "GvAuditor@2026",
    roles: ["auditor"],
    status: "active",
  },
  {
    email: "gv.member@sis.hust.edu.vn",
    fullName: "Giảng viên Kiểm thử (Member)",
    phone: "+84900000004",
    password: "GvMember@2026",
    roles: ["member"],
    status: "active",
  },
];

async function seedDatabase() {
  await Promise.all([
    Permission.deleteMany({}),
    Role.deleteMany({}),
    User.deleteMany({}),
  ]);
  await Promise.all([Permission.init(), Role.init(), User.init()]);

  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleIdByCode = Object.fromEntries(roles.map((r) => [r.code, r._id]));

  const baseTime = Date.now();
  for (let i = 0; i < USERS.length; i++) {
    const u = USERS[i];
    const ts = new Date(baseTime - i * 60000);
    await User.create({
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? null,
      status: u.status || "active",
      passwordHash: await bcrypt.hash(u.password, 10),
      roles: u.roles.map((code) => roleIdByCode[code]),
      createdAt: ts,
      updatedAt: ts,
    });
  }

  return {
    permissionsCount: PERMISSIONS.length,
    rolesCount: roles.length,
    usersCount: USERS.length,
  };
}

if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      const summary = await seedDatabase();
      console.log(
        `Đã tạo ${summary.permissionsCount} quyền, ${summary.rolesCount} vai trò, ${summary.usersCount} người dùng.`
      );
      await mongoose.disconnect();
    } catch (err) {
      console.error("Seed Error:", err);
      process.exit(1);
    }
  })();
}

module.exports = { PERMISSIONS, ROLES, USERS, seedDatabase };
