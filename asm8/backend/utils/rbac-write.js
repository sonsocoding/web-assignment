const { fail } = require("./http");

let tail = Promise.resolve();

// All membership, role lifetime, and user status changes use one queue in
// the single backend process. A failed write must still release the queue.
async function withWriteLock(write) {
  const prior = tail;
  let release;
  tail = new Promise((resolve) => { release = resolve; });
  await prior;
  try {
    return await write();
  } finally {
    release();
  }
}

function serializeWrite(handler) {
  return (req, res) => withWriteLock(() => handler(req, res));
}

function verifyGrant(codes, permissions) {
  const missing = [...new Set(codes)].filter((code) => !permissions.has(code));
  if (missing.length) {
    fail(403, "PRIVILEGE_ESCALATION", `Bạn thiếu các quyền: ${missing.join(", ")}.`);
  }
}

module.exports = { serializeWrite, withWriteLock, verifyGrant };
