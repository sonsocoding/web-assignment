const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { fail, isId } = require("../utils/http");

async function authenticate(req, res, next) {
  const header = req.get("Authorization");
  if (!header) fail(401, "UNAUTHENTICATED", "Bạn cần đăng nhập.");
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match) fail(401, "INVALID_TOKEN", "Token không hợp lệ.");

  let token;
  try {
    token = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) fail(401, "TOKEN_EXPIRED", "Phiên đăng nhập đã hết hạn.");
    fail(401, "INVALID_TOKEN", "Token không hợp lệ.");
  }
  if (!isId(token?.sub)) fail(401, "INVALID_TOKEN", "Token không hợp lệ.");

  const user = await User.findOne({ _id: token.sub, status: "active" }).populate("roles");
  if (!user) fail(401, "INVALID_TOKEN", "Tài khoản không còn hoạt động.");
  req.user = user;
  req.permissions = new Set(user.roles.flatMap((role) => role.permissions));
  next();
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.permissions.has(permission)) fail(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
    next();
  };
}

module.exports = { authenticate, requirePermission };
