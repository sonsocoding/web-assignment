require("dotenv").config();
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("./models/User");
const Role = require("./models/Role");
const Permission = require("./models/Permission");

const catalog = {
  "users:read": "Xem người dùng",
  "users:create": "Tạo người dùng",
  "users:update": "Cập nhật, khóa và mở khóa người dùng",
  "users:delete": "Xóa người dùng",
  "roles:read": "Xem vai trò và bộ quyền",
  "roles:create": "Tạo vai trò",
  "roles:update": "Cập nhật vai trò và bộ quyền",
  "roles:delete": "Xóa vai trò",
  "roles:assign": "Gán và gỡ vai trò",
  "permissions:read": "Xem danh mục quyền",
};

const auditor = ["users:read", "roles:read", "permissions:read"];
const roles = [
  ["super-admin", "Quản trị viên tối cao", Object.keys(catalog), true],
  ["user-manager", "Quản lý người dùng", [...auditor, "users:create", "users:update", "roles:assign"], true],
  ["auditor", "Kiểm toán viên", auditor, true],
  ["member", "Thành viên", [], true],
  ["tro-giang", "Trợ giảng", ["users:read", "roles:read"], false],
];

const accounts = [
  ["phambason05@gmail.com", "Phạm Bá Sơn", "super-admin", "SEED_OWNER_PASSWORD"],
  ["gv.admin@example.com", "Giảng viên · Quản trị", "super-admin", "SEED_GRADER_ADMIN_PASSWORD"],
  ["gv.manager@example.com", "Giảng viên · Quản lý", "user-manager", "SEED_GRADER_MANAGER_PASSWORD"],
  ["gv.auditor@example.com", "Giảng viên · Kiểm toán", "auditor", "SEED_GRADER_AUDITOR_PASSWORD"],
  ["gv.member@example.com", "Giảng viên · Thành viên", "member", "SEED_GRADER_MEMBER_PASSWORD"],
  ["nguyen.an@example.com", "Nguyễn Văn An (demo)", "member", "SEED_DEMO_PASSWORD"],
  ["nguyen.binh@example.com", "Nguyễn Thanh Bình (demo)", "tro-giang", "SEED_DEMO_PASSWORD"],
  ["tran.chi@example.com", "Trần Minh Chi (demo)", "member", "SEED_DEMO_PASSWORD"],
];

async function seed() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI.");
  for (const [, , , variable] of accounts) {
    const value = process.env[variable];
    if (!value || Buffer.byteLength(value) > 72 || !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(value)) {
      throw new Error(variable + " cần mật khẩu mạnh từ 8 ký tự, tối đa 72 byte.");
    }
  }

  await mongoose.connect(process.env.MONGODB_URI);
  try {
    await Promise.all([Permission.init(), Role.init(), User.init()]);
    for (const [code, description] of Object.entries(catalog)) {
      const [resource, action] = code.split(":");
      await Permission.updateOne({ code }, { $setOnInsert: { resource, action, description } }, { upsert: true });
    }

    const ids = new Map();
    for (const [code, name, permissions, isSystem] of roles) {
      let role = await Role.findOne({ code });
      if (!role) role = await Role.create({ code, name, permissions, isSystem });
      ids.set(code, role._id);
    }

    // Latest seed creation time places the owner first under the default sort.
    const first = Date.now() - accounts.length * 1000;
    for (const [index, [email, fullName, role, variable]] of accounts.entries()) {
      if (await User.exists({ email })) continue;
      const passwordHash = await bcrypt.hash(process.env[variable], 12);
      await User.create({
        email, fullName, passwordHash, roles: [ids.get(role)], createdAt: new Date(first + (accounts.length - index) * 1000),
      });
    }
    console.log("Đã tạo dữ liệu seed. Tài khoản đã có được giữ nguyên.");
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
