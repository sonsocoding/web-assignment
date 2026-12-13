const { Router } = require("express");
const { authenticate, requirePermission } = require("../middleware/auth");
const { readQuery } = require("../utils/route-input");
const { permissionsMatching } = require("../utils/permission-catalog");

const router = Router();

router.get("/permissions", authenticate, requirePermission("permissions:read"), async (req, res) => {
  const query = readQuery(req.query, { resource: (value) => value.trim().length > 0 });
  res.json(await permissionsMatching(query.resource ? { resource: query.resource.trim() } : {}));
});

module.exports = router;
