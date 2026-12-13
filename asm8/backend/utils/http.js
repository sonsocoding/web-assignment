const mongoose = require("mongoose");

function fail(status, code, message, details) {
  throw Object.assign(new Error(message), { status, code, details });
}

function isId(value) {
  return typeof value === "string" && mongoose.isObjectIdOrHexString(value);
}

function serializeUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone ?? null,
    status: user.status,
    roles: user.roles.map((role) => ({ id: String(role._id), code: role.code, name: role.name })),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function serializeRole(role, userCount = 0) {
  return {
    id: String(role._id),
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: role.permissions,
    userCount,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

module.exports = { fail, isId, serializeUser, serializeRole };
