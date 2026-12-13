const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, serializeUser } = require("../utils/http");

const router = express.Router();
const dummyHash = bcrypt.hashSync("unavailable-account", 12);

router.post("/auth/tokens", async (req, res) => {
  const { email, password, grantType } = req.body ?? {};
  const details = [];
  if (grantType !== "password") details.push({ field: "grantType", issue: "INVALID_VALUE", message: "grantType phải là password." });
  if (typeof email !== "string" || !email.trim()) details.push({ field: "email", issue: "INVALID_VALUE", message: "Vui lòng nhập email." });
  if (typeof password !== "string" || !password) details.push({ field: "password", issue: "INVALID_VALUE", message: "Vui lòng nhập mật khẩu." });
  if (details.length) fail(400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const user = await User.findOne({ email: email.trim().toLowerCase(), status: { $ne: "deleted" } }).select("+passwordHash");
  const valid = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  if (!valid || !user) fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  if (user.status === "locked") fail(403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");

  const result = await User.updateOne({ _id: user._id, status: "active" }, { $set: { lastLoginAt: new Date() } });
  if (!result.matchedCount) fail(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");

  const expiresIn = Number(process.env.ACCESS_TOKEN_TTL ?? 3600);
  const accessToken = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256", subject: String(user._id), expiresIn,
  });
  res.json({ tokenType: "Bearer", accessToken, expiresIn });
});

router.get("/me", authenticate, (req, res) => {
  res.json({ ...serializeUser(req.user), permissions: [...req.permissions].sort() });
});

module.exports = router;
