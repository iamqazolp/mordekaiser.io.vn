const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const {
  PERMISSIONS,
  ROLES,
  USERS,
} = require("../Assignment 08 - Backend/backend/seed");

const HEX24_RE = /^[a-f0-9]{24}$/i;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const ROLE_CODE_RE = /^[a-z][a-z0-9-]{2,49}$/;

const newId = () => crypto.randomBytes(12).toString("hex");
const detail = (field, issue, message) => ({ field, issue, message });

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details && details.length) error.details = details;
  return res.status(status).json({ error });
}

function notAllowedFields(body, allowed) {
  return Object.keys(body || {})
    .filter((k) => !allowed.includes(k))
    .map((k) =>
      detail(k, "FIELD_NOT_ALLOWED", `Trường '${k}' không được phép gửi lên endpoint này.`)
    );
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePaging(query, details) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) {
    details.push(detail("page", "INVALID_VALUE", "page phải là số nguyên >= 1."));
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    details.push(detail("limit", "OUT_OF_RANGE", "limit phải là số nguyên trong khoảng 1–100."));
  }
  return { page, limit };
}

function parseSort(raw, allowed, details) {
  const rules = [];
  for (const part of String(raw).split(",").map((s) => s.trim()).filter(Boolean)) {
    const field = part.replace(/^-/, "");
    if (!allowed.includes(field)) {
      details.push(detail("sort", "FIELD_NOT_SORTABLE", `Không hỗ trợ sắp xếp theo '${field}'.`));
      continue;
    }
    rules.push({ field, dir: part.startsWith("-") ? -1 : 1 });
  }
  return rules;
}

function compareValues(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  return String(a).localeCompare(String(b));
}

function sortItems(items, rules) {
  return [...items].sort((a, b) => {
    for (const { field, dir } of rules) {
      const cmp = compareValues(a[field], b[field]);
      if (cmp !== 0) return cmp * dir;
    }
    return String(a.id).localeCompare(String(b.id));
  });
}

let storePromise = null;

const deterministicId = (prefix, idx) =>
  (prefix + String(idx + 1).padStart(4, "0")).slice(0, 24);

async function getStore() {
  if (storePromise) return storePromise;
  storePromise = (async () => {
    const nowBase = Date.now() - 86400 * 1000;
    const permissions = PERMISSIONS.map((p) => ({ ...p }));
    const roles = ROLES.map((r, idx) => ({
      id: deterministicId("6717a1c2e4b0a1b2c3d4", idx),
      code: r.code,
      name: r.name,
      description: r.description ?? null,
      isSystem: Boolean(r.isSystem),
      permissions: [...r.permissions],
      createdAt: new Date(nowBase + idx * 1000).toISOString(),
      updatedAt: new Date(nowBase + idx * 1000).toISOString(),
    }));
    const roleIdByCode = Object.fromEntries(roles.map((r) => [r.code, r.id]));
    const users = [];
    const userBase = Date.now();
    for (let i = 0; i < USERS.length; i++) {
      const u = USERS[i];
      const ts = new Date(userBase - i * 60000).toISOString();
      users.push({
        id: deterministicId("6717a1c2e4b0a1b2c3e5", i),
        email: u.email.trim().toLowerCase(),
        fullName: u.fullName.trim(),
        phone: u.phone ?? null,
        passwordHash: await bcrypt.hash(u.password, 8),
        status: u.status || "active",
        roles: u.roles.map((code) => roleIdByCode[code]).filter(Boolean),
        lastLoginAt: null,
        createdAt: ts,
        updatedAt: ts,
      });
    }
    return { permissions, roles, users };
  })();
  return storePromise;
}

function createMemoryApp() {
  const app = express();
  const JWT_SECRET =
    process.env.JWT_SECRET || "it4409-mordekaiser-rbac-default-secret-2026";
  const ACCESS_TTL = Number(process.env.ACCESS_TOKEN_TTL || 3600);

  const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    "https://mordekaiser-io-vn.vercel.app,https://mordekaiser.io.vn,http://127.0.0.1:5500,http://localhost:5500"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Authorization", "Content-Type"],
      exposedHeaders: ["Location"],
    })
  );

  app.use(express.json({ limit: "100kb" }));

  const roleSummary = (r) => ({ id: r.id, code: r.code, name: r.name });
  const roleMap = (store) => new Map(store.roles.map((r) => [r.id, r]));

  function userView(store, u) {
    const rMap = roleMap(store);
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? null,
      status: u.status,
      roles: u.roles.map((id) => rMap.get(id)).filter(Boolean).map(roleSummary),
      lastLoginAt: u.lastLoginAt ?? null,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }

  function countUsersForRole(store, roleId) {
    return store.users.filter(
      (u) => u.status !== "deleted" && u.roles.includes(roleId)
    ).length;
  }

  function roleView(store, r) {
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description ?? null,
      isSystem: Boolean(r.isSystem),
      permissions: [...r.permissions],
      userCount: countUsersForRole(store, r.id),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  function isLastSuperAdmin(store, user) {
    const sa = store.roles.find((r) => r.code === "super-admin");
    if (!sa || !user.roles.includes(sa.id)) return false;
    const others = store.users.filter(
      (u) => u.id !== user.id && u.status === "active" && u.roles.includes(sa.id)
    ).length;
    return others === 0;
  }

  const missingPermissions = (codes, myPerms) =>
    [...new Set(codes || [])].filter((c) => !myPerms.has(c));

  async function authenticate(req, res, next) {
    const match = (req.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return fail(res, 401, "UNAUTHENTICATED", "Thiếu access token. Gửi header Authorization: Bearer <token>.");
    }
    let payload;
    try {
      payload = jwt.verify(match[1], JWT_SECRET);
    } catch (err) {
      return err.name === "TokenExpiredError"
        ? fail(res, 401, "TOKEN_EXPIRED", "Access token đã hết hạn. Vui lòng đăng nhập lại.")
        : fail(res, 401, "INVALID_TOKEN", "Access token không hợp lệ.");
    }
    const store = await getStore();
    const user = store.users.find((u) => u.id === payload.sub);
    if (!user || user.status !== "active") {
      return fail(res, 401, "INVALID_TOKEN", "Phiên đăng nhập không còn hiệu lực.");
    }
    const rMap = roleMap(store);
    req.store = store;
    req.user = user;
    req.permissions = new Set(
      user.roles.flatMap((id) => rMap.get(id)?.permissions || [])
    );
    next();
  }

  function requirePermission(...codes) {
    return (req, res, next) => {
      const missing = codes.filter((c) => !req.permissions.has(c));
      if (missing.length) {
        return fail(res, 403, "FORBIDDEN", `Bạn không có quyền thực hiện thao tác này (cần: ${missing.join(", ")}).`);
      }
      next();
    };
  }

  // A1: POST /api/v1/auth/tokens
  app.post("/api/v1/auth/tokens", async (req, res) => {
    const { grantType, email, password } = req.body || {};
    const details = [];
    if (grantType !== "password") details.push(detail("grantType", "UNSUPPORTED", "grantType phải có giá trị là 'password'."));
    if (!email || typeof email !== "string" || !email.trim()) details.push(detail("email", "REQUIRED", "Email không được để trống."));
    if (!password || typeof password !== "string") details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

    const store = await getStore();
    const norm = email.trim().toLowerCase();
    const user = store.users.find((u) => u.email === norm && u.status !== "deleted");
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
    if (user.status === "locked") return fail(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.");

    user.lastLoginAt = new Date().toISOString();
    user.updatedAt = user.lastLoginAt;
    const accessToken = jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: ACCESS_TTL });
    res.set("Cache-Control", "no-store");
    return res.json({ tokenType: "Bearer", accessToken, expiresIn: ACCESS_TTL });
  });

  // M1: GET /api/v1/me
  app.get("/api/v1/me", authenticate, (req, res) => {
    return res.json({
      ...userView(req.store, req.user),
      permissions: [...req.permissions].sort(),
    });
  });

  // U1: GET /api/v1/users
  app.get("/api/v1/users", authenticate, requirePermission("users:read"), (req, res) => {
    const q = req.query;
    const details = [];
    const { page, limit } = parsePaging(q, details);
    const sortRules = parseSort(q.sort || "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);
    if (q.status !== undefined && !["active", "locked"].includes(q.status)) {
      details.push(detail("status", "INVALID_VALUE", "status chỉ nhận 'active' hoặc 'locked'."));
    }
    if (q.roleId !== undefined && !HEX24_RE.test(String(q.roleId))) {
      details.push(detail("roleId", "INVALID_VALUE", "roleId phải là ObjectId hợp lệ."));
    }
    if (q.q !== undefined && String(q.q).trim().length < 2) {
      details.push(detail("q", "INVALID_VALUE", "Từ khóa tìm kiếm (q) phải có ít nhất 2 ký tự."));
    }
    if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

    let list = req.store.users.filter((u) =>
      q.status ? u.status === q.status : u.status !== "deleted"
    );
    if (q.roleId) list = list.filter((u) => u.roles.includes(String(q.roleId)));
    if (q.q) {
      const re = new RegExp(escapeRegex(String(q.q).trim()), "i");
      list = list.filter((u) => re.test(u.fullName) || re.test(u.email));
    }

    const sorted = sortItems(list, sortRules);
    const totalItems = sorted.length;
    const paged = sorted.slice((page - 1) * limit, page * limit);
    return res.json({
      data: paged.map((u) => userView(req.store, u)),
      meta: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) },
    });
  });

  // U2: POST /api/v1/users
  app.post("/api/v1/users", authenticate, requirePermission("users:create"), async (req, res) => {
    const body = req.body || {};
    const details = notAllowedFields(body, ["email", "fullName", "phone", "password", "roleIds"]);
    if (!body.email || typeof body.email !== "string" || !EMAIL_RE.test(body.email.trim())) {
      details.push(detail("email", body.email ? "INVALID_VALUE" : "REQUIRED", "Email không hợp lệ."));
    }
    if (!body.fullName || typeof body.fullName !== "string" || body.fullName.trim().length < 2 || body.fullName.trim().length > 100) {
      details.push(detail("fullName", body.fullName ? "INVALID_VALUE" : "REQUIRED", "Họ tên phải từ 2 đến 100 ký tự."));
    }
    if (body.phone !== undefined && body.phone !== null && (typeof body.phone !== "string" || !PHONE_RE.test(body.phone))) {
      details.push(detail("phone", "INVALID_VALUE", "Số điện thoại phải theo định dạng E.164."));
    }
    if (!body.password || typeof body.password !== "string") {
      details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
    } else if (!PASSWORD_RE.test(body.password)) {
      details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."));
    }
    if (body.roleIds !== undefined && (!Array.isArray(body.roleIds) || !body.roleIds.every((id) => HEX24_RE.test(String(id))))) {
      details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId hợp lệ."));
    }
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

    const roleIds = [...new Set((body.roleIds || []).map(String))];
    let assignedRoleIds = [];
    if (roleIds.length) {
      if (!req.permissions.has("roles:assign")) {
        return fail(res, 403, "FORBIDDEN", "Gán vai trò khi tạo người dùng yêu cầu quyền roles:assign.");
      }
      const roles = roleIds.map((id) => req.store.roles.find((r) => r.id === id)).filter(Boolean);
      if (roles.length !== roleIds.length) return fail(res, 400, "ROLE_NOT_FOUND", "Có vai trò không tồn tại trong roleIds.");
      const missing = missingPermissions(roles.flatMap((r) => r.permissions), req.permissions);
      if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán vai trò vượt quyền (thiếu: ${missing.join(", ")}).`);
      assignedRoleIds = roles.map((r) => r.id);
    } else {
      const member = req.store.roles.find((r) => r.code === "member");
      assignedRoleIds = member ? [member.id] : [];
    }

    const email = body.email.trim().toLowerCase();
    if (req.store.users.some((u) => u.email === email)) {
      return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    }

    const now = new Date().toISOString();
    const user = {
      id: newId(),
      email,
      fullName: body.fullName.trim(),
      phone: body.phone ?? null,
      passwordHash: await bcrypt.hash(body.password, 8),
      status: "active",
      roles: assignedRoleIds,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    req.store.users.push(user);
    return res.status(201).location(`/api/v1/users/${user.id}`).json(userView(req.store, user));
  });

  function loadUser(req, res, next) {
    const id = req.params.userId;
    const u = HEX24_RE.test(id) ? req.store.users.find((x) => x.id === id && x.status !== "deleted") : null;
    if (!u) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
    req.target = u;
    next();
  }

  function loadRole(req, res, next) {
    const id = req.params.roleId;
    const r = HEX24_RE.test(id) ? req.store.roles.find((x) => x.id === id) : null;
    if (!r) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    req.role = r;
    next();
  }

  app.get("/api/v1/users/:userId", authenticate, requirePermission("users:read"), loadUser, (req, res) =>
    res.json(userView(req.store, req.target))
  );

  app.patch("/api/v1/users/:userId", authenticate, requirePermission("users:update"), loadUser, (req, res) => {
    const body = req.body || {};
    const details = notAllowedFields(body, ["fullName", "phone", "email", "status"]);
    if ("email" in body && (typeof body.email !== "string" || !EMAIL_RE.test(body.email.trim()))) {
      details.push(detail("email", "INVALID_VALUE", "Email không hợp lệ."));
    }
    if ("fullName" in body && (typeof body.fullName !== "string" || body.fullName.trim().length < 2 || body.fullName.trim().length > 100)) {
      details.push(detail("fullName", "INVALID_VALUE", "Họ tên phải từ 2 đến 100 ký tự."));
    }
    if ("phone" in body && body.phone !== null && (typeof body.phone !== "string" || !PHONE_RE.test(body.phone))) {
      details.push(detail("phone", "INVALID_VALUE", "Số điện thoại phải theo định dạng E.164."));
    }
    if ("status" in body && !["active", "locked"].includes(body.status)) {
      details.push(detail("status", "INVALID_VALUE", "status chỉ nhận 'active' hoặc 'locked'."));
    }
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

    if (body.status === "locked") {
      if (req.target.id === req.user.id) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự khóa tài khoản của chính mình.");
      if (isLastSuperAdmin(req.store, req.target)) return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể khóa quản trị viên tối cao cuối cùng.");
    }
    if ("email" in body) {
      const norm = body.email.trim().toLowerCase();
      if (req.store.users.some((u) => u.id !== req.target.id && u.email === norm)) {
        return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
      }
      req.target.email = norm;
    }
    if ("fullName" in body) req.target.fullName = body.fullName.trim();
    if ("phone" in body) req.target.phone = body.phone;
    if ("status" in body) req.target.status = body.status;
    req.target.updatedAt = new Date().toISOString();
    return res.json(userView(req.store, req.target));
  });

  app.delete("/api/v1/users/:userId", authenticate, requirePermission("users:delete"), loadUser, (req, res) => {
    if (req.target.id === req.user.id) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự xóa tài khoản của chính mình.");
    if (isLastSuperAdmin(req.store, req.target)) return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể xóa quản trị viên tối cao cuối cùng.");
    req.target.status = "deleted";
    req.target.updatedAt = new Date().toISOString();
    return res.status(204).end();
  });

  app.get("/api/v1/users/:userId/roles", authenticate, requirePermission("users:read"), loadUser, (req, res) => {
    const rMap = roleMap(req.store);
    const data = req.target.roles.map((id) => rMap.get(id)).filter(Boolean).map(roleSummary);
    return res.json({ data, meta: { totalItems: data.length } });
  });

  app.put("/api/v1/users/:userId/roles/:roleId", authenticate, requirePermission("roles:assign"), loadUser, loadRole, (req, res) => {
    const missing = missingPermissions(req.role.permissions, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán vai trò '${req.role.code}' vì thiếu quyền: ${missing.join(", ")}.`);
    if (!req.target.roles.includes(req.role.id)) req.target.roles.push(req.role.id);
    return res.status(204).end();
  });

  app.delete("/api/v1/users/:userId/roles/:roleId", authenticate, requirePermission("roles:assign"), loadUser, loadRole, (req, res) => {
    if (req.target.id === req.user.id) return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Bạn không thể tự gỡ vai trò của chính mình.");
    const missing = missingPermissions(req.role.permissions, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gỡ vai trò '${req.role.code}' vì thiếu quyền: ${missing.join(", ")}.`);
    if (req.role.code === "super-admin" && isLastSuperAdmin(req.store, req.target)) {
      return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể gỡ super-admin khỏi quản trị viên tối cao cuối cùng.");
    }
    req.target.roles = req.target.roles.filter((id) => id !== req.role.id);
    return res.status(204).end();
  });

  // Roles
  app.get("/api/v1/roles", authenticate, requirePermission("roles:read"), (req, res) => {
    const q = req.query;
    const details = [];
    const { page, limit } = parsePaging(q, details);
    const sortRules = parseSort(q.sort || "name", ["name", "code", "createdAt"], details);
    if (q.q !== undefined && String(q.q).trim().length < 2) {
      details.push(detail("q", "INVALID_VALUE", "Từ khóa tìm kiếm phải có ít nhất 2 ký tự."));
    }
    if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

    let list = [...req.store.roles];
    if (q.q) {
      const re = new RegExp(escapeRegex(String(q.q).trim()), "i");
      list = list.filter((r) => re.test(r.name) || re.test(r.code));
    }
    const sorted = sortItems(list, sortRules);
    const totalItems = sorted.length;
    const paged = sorted.slice((page - 1) * limit, page * limit);
    return res.json({
      data: paged.map((r) => roleView(req.store, r)),
      meta: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) },
    });
  });

  function checkPermList(store, perms) {
    if (!Array.isArray(perms) || !perms.every((p) => typeof p === "string")) {
      return { status: 400, code: "VALIDATION_ERROR", message: "Dữ liệu đầu vào không hợp lệ.", details: [detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")] };
    }
    const known = new Set(store.permissions.map((p) => p.code));
    const unknown = [...new Set(perms)].filter((p) => !known.has(p));
    if (unknown.length) {
      return { status: 400, code: "PERMISSION_NOT_FOUND", message: "Danh sách quyền chứa mã không tồn tại.", details: unknown.map((p) => detail("permissions", "NOT_FOUND", `Quyền '${p}' không tồn tại.`)) };
    }
    return null;
  }

  app.post("/api/v1/roles", authenticate, requirePermission("roles:create"), (req, res) => {
    const body = req.body || {};
    const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
    if (!body.code || typeof body.code !== "string" || !ROLE_CODE_RE.test(body.code.trim())) {
      details.push(detail("code", body.code ? "INVALID_VALUE" : "REQUIRED", "Mã vai trò không hợp lệ."));
    }
    if (!body.name || typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      details.push(detail("name", body.name ? "INVALID_VALUE" : "REQUIRED", "Tên vai trò phải từ 2 đến 100 ký tự."));
    }
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

    const perms = body.permissions === undefined ? [] : body.permissions;
    const pErr = checkPermList(req.store, perms);
    if (pErr) return fail(res, pErr.status, pErr.code, pErr.message, pErr.details);

    const uniquePerms = [...new Set(perms)].sort();
    const missing = missingPermissions(uniquePerms, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể cấp quyền bạn không có: ${missing.join(", ")}.`);

    const code = body.code.trim();
    if (req.store.roles.some((r) => r.code === code)) {
      return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    }

    const now = new Date().toISOString();
    const role = {
      id: newId(),
      code,
      name: body.name.trim(),
      description: body.description ?? null,
      isSystem: false,
      permissions: uniquePerms,
      createdAt: now,
      updatedAt: now,
    };
    req.store.roles.push(role);
    return res.status(201).location(`/api/v1/roles/${role.id}`).json(roleView(req.store, role));
  });

  app.get("/api/v1/roles/:roleId", authenticate, requirePermission("roles:read"), loadRole, (req, res) =>
    res.json(roleView(req.store, req.role))
  );

  app.patch("/api/v1/roles/:roleId", authenticate, requirePermission("roles:update"), loadRole, (req, res) => {
    const body = req.body || {};
    const details = notAllowedFields(body, ["name", "description"]);
    if ("name" in body && (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100)) {
      details.push(detail("name", "INVALID_VALUE", "Tên vai trò phải từ 2 đến 100 ký tự."));
    }
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
    if ("name" in body) req.role.name = body.name.trim();
    if ("description" in body) req.role.description = body.description;
    req.role.updatedAt = new Date().toISOString();
    return res.json(roleView(req.store, req.role));
  });

  app.delete("/api/v1/roles/:roleId", authenticate, requirePermission("roles:delete"), loadRole, (req, res) => {
    if (req.role.isSystem) return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể xóa vai trò hệ thống.");
    const used = countUsersForRole(req.store, req.role.id);
    if (used > 0) return fail(res, 409, "ROLE_IN_USE", `Không thể xóa vai trò đang được gán cho ${used} người dùng.`);
    req.store.roles = req.store.roles.filter((r) => r.id !== req.role.id);
    return res.status(204).end();
  });

  app.get("/api/v1/roles/:roleId/permissions", authenticate, requirePermission("roles:read"), loadRole, (req, res) => {
    const set = new Set(req.role.permissions);
    const data = req.store.permissions
      .filter((p) => set.has(p.code))
      .sort((a, b) => a.resource.localeCompare(b.resource) || a.code.localeCompare(b.code));
    return res.json({ data, meta: { totalItems: data.length } });
  });

  app.put("/api/v1/roles/:roleId/permissions", authenticate, requirePermission("roles:update"), loadRole, (req, res) => {
    const body = req.body || {};
    const details = notAllowedFields(body, ["permissions"]);
    if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

    const pErr = checkPermList(req.store, body.permissions);
    if (pErr) return fail(res, pErr.status, pErr.code, pErr.message, pErr.details);
    if (req.role.isSystem) return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể thay đổi bộ quyền của vai trò hệ thống.");

    const oldSet = new Set(req.role.permissions);
    const newUnique = [...new Set(body.permissions)].sort();
    const newSet = new Set(newUnique);
    const delta = [
      ...newUnique.filter((p) => !oldSet.has(p)),
      ...[...oldSet].filter((p) => !newSet.has(p)),
    ];
    const missing = missingPermissions(delta, req.permissions);
    if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể thay đổi quyền bạn không có: ${missing.join(", ")}.`);

    req.role.permissions = newUnique;
    req.role.updatedAt = new Date().toISOString();
    return res.json(roleView(req.store, req.role));
  });

  // Permissions
  app.get("/api/v1/permissions", authenticate, requirePermission("permissions:read"), (req, res) => {
    let data = [...req.store.permissions];
    if (req.query.resource) {
      data = data.filter((p) => p.resource === String(req.query.resource).trim());
    }
    data.sort((a, b) => a.resource.localeCompare(b.resource) || a.code.localeCompare(b.code));
    return res.json({ data, meta: { totalItems: data.length } });
  });

  app.use((req, res) =>
    fail(res, 404, "ENDPOINT_NOT_FOUND", `Không có endpoint ${req.method} ${req.path}.`)
  );

  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
      return fail(res, 400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
    }
    console.error(err);
    return fail(res, 500, "INTERNAL_ERROR", "Đã có lỗi phía server. Vui lòng thử lại sau.");
  });

  return app;
}

module.exports = createMemoryApp;
