const Role = require("../models/Role");
const User = require("../models/User");

const missingPermissions = (codes, myPermissions) =>
  [...new Set(codes || [])].filter((code) => !myPermissions.has(code));

async function isLastSuperAdmin(user) {
  const sa = await Role.findOne({ code: "super-admin" });
  if (!sa) return false;
  const hasSuperAdmin = (user.roles || []).some(
    (r) => String(r._id || r) === String(sa._id)
  );
  if (!hasSuperAdmin) return false;
  const others = await User.countDocuments({
    _id: { $ne: user._id },
    status: "active",
    roles: sa._id,
  });
  return others === 0;
}

module.exports = { missingPermissions, isLastSuperAdmin };
