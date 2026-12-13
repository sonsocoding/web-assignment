const Permission = require("../models/Permission");
const { fail } = require("./http");

async function permissionsMatching(filter) {
  const data = await Permission.find(filter)
    .select("code resource action description -_id")
    .sort({ resource: 1, code: 1 })
    .lean();
  return { data, meta: { totalItems: data.length } };
}

async function validatePermissionCodes(values) {
  const codes = [...new Set(values)];
  const { data } = await permissionsMatching({ code: { $in: codes } });
  const known = new Set(data.map((permission) => permission.code));
  const unknown = codes.filter((code) => !known.has(code));
  if (unknown.length) {
    fail(400, "PERMISSION_NOT_FOUND", "Có mã quyền không tồn tại.", unknown.map((code) => ({
      field: "permissions",
      issue: "NOT_FOUND",
      message: `Quyền '${code}' không tồn tại.`,
    })));
  }
  return codes;
}

module.exports = { permissionsMatching, validatePermissionCodes };
