const express = require("express");
const cors = require("cors");
const { fail, detail } = require("./utils/http");

function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type"],
      exposedHeaders: ["Location"],
    })
  );

  app.use(express.json({ limit: "100kb" }));

  // Routes
  app.use("/api/v1", require("./routes/auth"));
  app.use("/api/v1/users", require("./routes/users"));
  app.use("/api/v1/roles", require("./routes/roles"));
  app.use("/api/v1/permissions", require("./routes/permissions"));

  // 404 JSON cho endpoint không tồn tại
  app.use((req, res) =>
    fail(
      res,
      404,
      "ENDPOINT_NOT_FOUND",
      `Không có endpoint ${req.method} ${req.path}.`
    )
  );

  // Error handler chung
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return fail(res, 400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
    }

    if (err.name === "ValidationError") {
      const details = Object.values(err.errors).map((e) =>
        detail(
          e.path,
          e.kind === "required" ? "REQUIRED" : "INVALID_VALUE",
          e.message
        )
      );
      return fail(
        res,
        400,
        "VALIDATION_ERROR",
        "Dữ liệu đầu vào không hợp lệ.",
        details
      );
    }

    if (err.code === 11000) {
      const pattern = err.keyPattern || {};
      if (pattern.email) {
        return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
      }
      if (pattern.code) {
        return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
      }
      return fail(res, 409, "CONFLICT", "Dữ liệu bị trùng.");
    }

    console.error(err);
    return fail(
      res,
      500,
      "INTERNAL_ERROR",
      "Đã có lỗi phía server. Vui lòng thử lại sau."
    );
  });

  return app;
}

module.exports = createApp;
