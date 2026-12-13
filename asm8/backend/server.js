require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { fail } = require("./utils/http");
const auth = require("./routes/auth");
const users = require("./routes/users");
const roles = require("./routes/roles");
const permissions = require("./routes/permissions");
const User = require("./models/User");
const Role = require("./models/Role");
const Permission = require("./models/Permission");

const app = express();
app.disable("x-powered-by");
const origins = (process.env.CORS_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin: origins,
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["Location"],
}));
app.use(express.json({ limit: "32kb" }));
app.get("/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "unavailable" });
});
app.use("/api/v1", auth, users, roles, permissions);
app.use(() => fail(404, "ENDPOINT_NOT_FOUND", "Endpoint không tồn tại."));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  let { status, code, message, details } = error;
  if (error.type === "entity.parse.failed") {
    status = 400;
    code = "MALFORMED_JSON";
    message = "Body không phải JSON hợp lệ.";
  } else if (error.type === "entity.too.large") {
    status = 413;
    code = "PAYLOAD_TOO_LARGE";
    message = "Dữ liệu gửi lên quá lớn.";
  } else if (error.code === 11000) {
    status = 409;
    const email = Object.hasOwn(error.keyPattern ?? error.keyValue ?? {}, "email");
    code = email ? "EMAIL_ALREADY_EXISTS" : "ROLE_CODE_EXISTS";
    message = email ? "Email đã tồn tại." : "Mã vai trò đã tồn tại.";
  } else if (error.name === "ValidationError") {
    status = 400;
    code = "VALIDATION_ERROR";
    message = "Dữ liệu đầu vào không hợp lệ.";
    details = Object.values(error.errors).map(({ path }) => ({
      field: path, issue: "INVALID_VALUE", message: "Giá trị không hợp lệ.",
    }));
  }
  if (!Number.isInteger(status) || status < 400 || status > 499 || typeof code !== "string") {
    console.error(error);
    return res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Máy chủ gặp lỗi." } });
  }

  res.status(status).json({ error: { code, message, ...(details?.length ? { details } : {}) } });
});

async function start() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    throw new Error("Thiếu MONGODB_URI hoặc JWT_SECRET.");
  }
  const ttl = Number(process.env.ACCESS_TOKEN_TTL ?? 3600);
  if (!Number.isSafeInteger(ttl) || ttl < 1) throw new Error("ACCESS_TOKEN_TTL phải là số giây nguyên dương.");
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([User.init(), Role.init(), Permission.init()]);
  const port = Number(process.env.PORT ?? 3001);
  app.listen(port, "0.0.0.0", () => console.log("RBAC API đang chạy tại cổng " + port));
}

if (require.main === module) {
  void (async () => {
    try {
      await start();
    } catch (error) {
      console.error("Không thể khởi động backend:", error.message);
      process.exit(1);
    }
  })();
}

module.exports = app;
