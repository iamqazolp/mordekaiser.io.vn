const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, detail, userView } = require("../utils/http");

const router = express.Router();

router.post("/auth/tokens", async (req, res) => {
  const { grantType, email, password } = req.body || {};
  const details = [];
  if (grantType !== "password") {
    details.push(
      detail("grantType", "UNSUPPORTED", "grantType phải có giá trị là 'password'.")
    );
  }
  if (!email || typeof email !== "string" || !email.trim()) {
    details.push(detail("email", "REQUIRED", "Email không được để trống."));
  }
  if (!password || typeof password !== "string") {
    details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({
    email: normalizedEmail,
    status: { $ne: "deleted" },
  }).select("+passwordHash");

  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) {
    return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
  }

  if (user.status === "locked") {
    return fail(
      res,
      403,
      "ACCOUNT_LOCKED",
      "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên."
    );
  }

  user.lastLoginAt = new Date();
  await user.save();

  const ttl = Number(process.env.ACCESS_TOKEN_TTL || 3600);
  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    expiresIn: ttl,
  });

  res.set("Cache-Control", "no-store");
  return res.json({
    tokenType: "Bearer",
    accessToken,
    expiresIn: ttl,
  });
});

router.get("/me", authenticate, (req, res) => {
  return res.json({
    ...userView(req.user),
    permissions: [...req.permissions].sort(),
  });
});

module.exports = router;
