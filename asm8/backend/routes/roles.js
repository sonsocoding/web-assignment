const { Router } = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const { authenticate, requirePermission } = require("../middleware/auth");
const { fail, serializeRole, isId } = require("../utils/http");
const {
  readBody, readQuery, nameRule, stringArrayRule, trim, listRules, listOptions, listPage, searchPattern,
} = require("../utils/route-input");
const { serializeWrite, verifyGrant } = require("../utils/rbac-write");
const { permissionsMatching, validatePermissionCodes } = require("../utils/permission-catalog");

const router = Router();
const roleListRules = listRules(["name", "code", "createdAt"]);
const patchRules = {
  name: nameRule,
  description: {
    normalize: trim,
    test: (value) => typeof value === "string",
    message: "Mô tả phải là chuỗi.",
  },
};
const createRules = {
  ...patchRules,
  code: {
    normalize: trim,
    test: (value) => typeof value === "string" && /^[a-z][a-z0-9-]{2,49}$/.test(value),
    message: "Mã phải có 3–50 ký tự, bắt đầu bằng chữ thường và chỉ gồm chữ thường, số, dấu gạch ngang.",
  },
  permissions: stringArrayRule,
};

router.use("/roles", authenticate);

async function findRole(id) {
  const role = isId(id) && await Role.findById(id);
  if (!role) fail(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  return role;
}

function countUsers(role) {
  return User.countDocuments({ roles: role._id, status: { $ne: "deleted" } });
}

function protectSystemRole(role) {
  if (role.isSystem) fail(409, "SYSTEM_ROLE_PROTECTED", "Vai trò hệ thống được bảo vệ.");
}

router.get("/roles", requirePermission("roles:read"), async (req, res) => {
  const query = readQuery(req.query, roleListRules);
  const filter = {};
  if (query.q) {
    const pattern = searchPattern(query.q);
    filter.$or = [{ name: pattern }, { code: pattern }];
  }
  const { records, meta } = await listPage(Role, filter, listOptions(query, "name"));
  const data = await Promise.all(records.map(async (role) => serializeRole(role, await countUsers(role))));
  res.json({ data, meta });
});

router.post("/roles", requirePermission("roles:create"), serializeWrite(async (req, res) => {
  const input = readBody(req.body, createRules, ["code", "name", "permissions"]);
  const permissions = await validatePermissionCodes(input.permissions);
  verifyGrant(permissions, req.permissions);
  if (await Role.exists({ code: input.code })) fail(409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
  const role = await Role.create({ ...input, permissions });
  res.status(201).location(`/api/v1/roles/${role.id}`).json(serializeRole(role, 0));
}));

router.get("/roles/:roleId", requirePermission("roles:read"), async (req, res) => {
  const role = await findRole(req.params.roleId);
  res.json(serializeRole(role, await countUsers(role)));
});

router.patch("/roles/:roleId", requirePermission("roles:update"), serializeWrite(async (req, res) => {
  const fields = readBody(req.body, patchRules);
  const role = await findRole(req.params.roleId);
  role.set(fields);
  await role.save();
  res.json(serializeRole(role, await countUsers(role)));
}));

router.delete("/roles/:roleId", requirePermission("roles:delete"), serializeWrite(async (req, res) => {
  const role = await findRole(req.params.roleId);
  protectSystemRole(role);
  if (await countUsers(role)) fail(409, "ROLE_IN_USE", "Vai trò đang được gán cho người dùng.");
  await role.deleteOne();
  res.status(204).end();
}));

router.get("/roles/:roleId/permissions", requirePermission("roles:read"), async (req, res) => {
  const role = await findRole(req.params.roleId);
  res.json(await permissionsMatching({ code: { $in: role.permissions } }));
});

router.put("/roles/:roleId/permissions", requirePermission("roles:update"), serializeWrite(async (req, res) => {
  const role = await findRole(req.params.roleId);
  protectSystemRole(role);
  const input = readBody(req.body, { permissions: stringArrayRule }, ["permissions"]);
  const permissions = await validatePermissionCodes(input.permissions);
  const added = permissions.filter((code) => !role.permissions.includes(code));
  const removed = role.permissions.filter((code) => !permissions.includes(code));
  verifyGrant([...added, ...removed], req.permissions);
  role.permissions = permissions;
  await role.save();
  res.json(serializeRole(role, await countUsers(role)));
}));

module.exports = router;
