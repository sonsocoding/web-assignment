const { Router } = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const { authenticate, requirePermission } = require("../middleware/auth");
const { fail, serializeUser, isId } = require("../utils/http");
const {
  readBody, readQuery, userRules, passwordRule, listRules, listOptions, listPage, searchPattern,
} = require("../utils/route-input");
const { serializeWrite, withWriteLock, verifyGrant } = require("../utils/rbac-write");

const router = Router();
const visible = { status: { $ne: "deleted" } };
const statusRule = (value) => value === "active" || value === "locked";
const userListRules = {
  ...listRules(["fullName", "email", "createdAt", "lastLoginAt"]),
  status: statusRule,
  roleId: isId,
};
const createRules = {
  ...userRules,
  password: passwordRule,
  roleIds: {
    test: (value) => Array.isArray(value) && value.every((id) => typeof id === "string" && isId(id)),
    message: "Vai trò phải là một mảng ID hợp lệ.",
  },
};
const patchRules = {
  ...userRules,
  status: { test: statusRule, message: "Trạng thái phải là active hoặc locked." },
};

router.use("/users", authenticate);

async function findUser(id) {
  const user = isId(id) && await User.findOne({ _id: id, ...visible }).populate("roles");
  if (!user) fail(404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  return user;
}

async function findRole(id) {
  const role = isId(id) && await Role.findById(id);
  if (!role) fail(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  return role;
}

function forbidSelf(actor, target, message) {
  if (String(actor._id) === String(target._id)) fail(403, "SELF_ACTION_FORBIDDEN", message);
}

async function protectLastSuperAdmin(user) {
  const adminRole = user.roles.find((role) => role.code === "super-admin");
  if (user.status !== "active" || !adminRole) return;
  const anotherAdmin = await User.exists({ _id: { $ne: user._id }, roles: adminRole._id, status: "active" });
  if (!anotherAdmin) fail(409, "LAST_SUPER_ADMIN", "Phải còn ít nhất một quản trị viên tối cao đang hoạt động.");
}

router.get("/users", requirePermission("users:read"), async (req, res) => {
  const query = readQuery(req.query, userListRules);
  const filter = { ...visible };
  if (query.status) filter.status = query.status;
  if (query.roleId) filter.roles = query.roleId;
  if (query.q) {
    const pattern = searchPattern(query.q);
    filter.$or = [{ fullName: pattern }, { email: pattern }];
  }

  const { records, meta } = await listPage(
    User, filter, listOptions(query, "-createdAt"), (find) => find.populate("roles"),
  );
  res.json({ data: records.map(serializeUser), meta });
});

router.post("/users", requirePermission("users:create"), async (req, res) => {
  const input = readBody(req.body, createRules, ["fullName", "email", "password"]);
  const { password, roleIds = [], ...fields } = input;
  const ids = [...new Set(roleIds.map((id) => id.toLowerCase()))];
  if (ids.length && !req.permissions.has("roles:assign")) {
    fail(403, "FORBIDDEN", "Bạn cần quyền gán vai trò để chọn vai trò cho người dùng.");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await withWriteLock(async () => {
    const roles = ids.length ? await Role.find({ _id: { $in: ids } }) : await Role.find({ code: "member" });
    if (ids.length && roles.length !== ids.length) {
      fail(400, "ROLE_NOT_FOUND", "Có vai trò trong danh sách không tồn tại.");
    }
    if (!roles.length) fail(500, "INTERNAL_ERROR", "Danh mục vai trò mặc định chưa được khởi tạo.");
    if (ids.length) verifyGrant(roles.flatMap((role) => role.permissions), req.permissions);
    if (await User.exists({ email: fields.email })) {
      fail(409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    }
    const user = await User.create({ ...fields, passwordHash, roles: roles.map((role) => role._id) });
    await user.populate("roles");
    res.status(201).location(`/api/v1/users/${user.id}`).json(serializeUser(user));
  });
});

router.get("/users/:userId", requirePermission("users:read"), async (req, res) => {
  res.json(serializeUser(await findUser(req.params.userId)));
});

router.patch("/users/:userId", requirePermission("users:update"), serializeWrite(async (req, res) => {
  const fields = readBody(req.body, patchRules);
  const user = await findUser(req.params.userId);
  if (fields.status === "locked") {
    forbidSelf(req.user, user, "Bạn không thể tự khóa tài khoản.");
    await protectLastSuperAdmin(user);
  }
  if (fields.email && fields.email !== user.email && await User.exists({ email: fields.email })) {
    fail(409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  }
  user.set(fields);
  await user.save();
  res.json(serializeUser(user));
}));

router.delete("/users/:userId", requirePermission("users:delete"), serializeWrite(async (req, res) => {
  const user = await findUser(req.params.userId);
  forbidSelf(req.user, user, "Bạn không thể tự xóa tài khoản.");
  await protectLastSuperAdmin(user);
  user.status = "deleted";
  await user.save();
  res.status(204).end();
}));

router.get("/users/:userId/roles", requirePermission("users:read"), async (req, res) => {
  const user = await findUser(req.params.userId);
  const { roles: data } = serializeUser(user);
  res.json({ data, meta: { totalItems: data.length } });
});

router.put("/users/:userId/roles/:roleId", requirePermission("roles:assign"), serializeWrite(async (req, res) => {
  const user = await findUser(req.params.userId);
  const role = await findRole(req.params.roleId);
  verifyGrant(role.permissions, req.permissions);
  await User.updateOne({ _id: user._id }, { $addToSet: { roles: role._id } });
  res.status(204).end();
}));

router.delete("/users/:userId/roles/:roleId", requirePermission("roles:assign"), serializeWrite(async (req, res) => {
  const user = await findUser(req.params.userId);
  const role = await findRole(req.params.roleId);
  forbidSelf(req.user, user, "Bạn không thể tự gỡ vai trò.");
  verifyGrant(role.permissions, req.permissions);
  if (role.code === "super-admin") await protectLastSuperAdmin(user);
  await User.updateOne({ _id: user._id }, { $pull: { roles: role._id } });
  res.status(204).end();
}));

module.exports = router;
