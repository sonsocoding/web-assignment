const { fail } = require("./http");

const emailPattern = /^\S+@\S+\.\S+$/;
const phonePattern = /^\+[1-9]\d{7,14}$/;
const passwordPattern = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

function readBody(body, rules, required = []) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "VALIDATION_ERROR", "Dữ liệu đầu vào phải là đối tượng JSON.", [
      { field: "body", issue: "INVALID_TYPE", message: "Cần truyền đối tượng JSON." },
    ]);
  }

  const details = [];
  const value = {};
  for (const [field, input] of Object.entries(body)) {
    if (!Object.hasOwn(rules, field)) {
      details.push({ field, issue: "FIELD_NOT_ALLOWED", message: `Không được gửi trường ${field}.` });
      continue;
    }
    const { test, normalize = (item) => item, issue = "INVALID_VALUE", message } = rules[field];
    const normalized = normalize(input);
    if (test(normalized)) value[field] = normalized;
    else details.push({ field, issue, message });
  }

  for (const field of required.filter((key) => !Object.hasOwn(body, key))) {
    details.push({ field, issue: "REQUIRED", message: `Thiếu trường ${field}.` });
  }
  if (details.length) fail(400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  return value;
}

function trim(item) {
  return typeof item === "string" ? item.trim() : item;
}

const nameRule = {
  normalize: trim,
  test: (value) => typeof value === "string" && value.length >= 2 && value.length <= 100,
  message: "Tên phải dài từ 2 đến 100 ký tự.",
};

const userRules = {
  fullName: nameRule,
  email: {
    normalize: (value) => typeof value === "string" ? value.trim().toLowerCase() : value,
    test: (value) => typeof value === "string" && emailPattern.test(value),
    message: "Email không đúng định dạng.",
  },
  phone: {
    normalize: (value) => trim(value) === "" ? null : trim(value),
    test: (value) => value === null || (typeof value === "string" && phonePattern.test(value)),
    message: "Số điện thoại phải có dạng E.164, ví dụ +84912345678.",
  },
};

const passwordRule = {
  test: (value) => typeof value === "string" && passwordPattern.test(value) && Buffer.byteLength(value) <= 72,
  issue: "WEAK_PASSWORD",
  message: "Mật khẩu cần ít nhất 8 ký tự, gồm chữ hoa, số và ký tự đặc biệt, tối đa 72 byte.",
};

const stringArrayRule = {
  test: (value) => Array.isArray(value) && value.every((item) => typeof item === "string"),
  issue: "INVALID_TYPE",
  message: "Giá trị phải là một mảng chuỗi.",
};

function readQuery(query, rules) {
  const details = [];
  const value = {};
  for (const [field, input] of Object.entries(query)) {
    if (Object.hasOwn(rules, field) && typeof input === "string" && rules[field](input)) {
      value[field] = input;
    } else {
      details.push({ field, issue: "INVALID_VALUE", message: `Tham số ${field} không hợp lệ.` });
    }
  }
  if (details.length) fail(400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  return value;
}

function positiveInteger(value, max = Number.MAX_SAFE_INTEGER) {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;
}

function listRules(fields) {
  return {
    page: positiveInteger,
    limit: (value) => positiveInteger(value, 100),
    q: (value) => value.trim().length >= 2,
    sort: (value) => fields.includes(value.replace(/^-/, "")),
  };
}

function listOptions(query, defaultSort) {
  const requestedSort = query.sort ?? defaultSort;
  const descending = requestedSort.startsWith("-");
  return {
    page: Number(query.page ?? 1),
    limit: Number(query.limit ?? 10),
    sort: { [requestedSort.replace(/^-/, "")]: descending ? -1 : 1, _id: 1 },
  };
}

async function listPage(Model, filter, options, select = (query) => query) {
  const { page, limit, sort } = options;
  const skip = (page - 1) * limit;
  // Prevent an out-of-range JS offset from being sent to MongoDB.
  const find = skip > Number.MAX_SAFE_INTEGER
    ? Promise.resolve([])
    : select(Model.find(filter).sort(sort).skip(skip).limit(limit));
  const [records, totalItems] = await Promise.all([find, Model.countDocuments(filter)]);
  return { records, meta: { page, limit, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / limit)) } };
}

function searchPattern(value) {
  return new RegExp(value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

module.exports = {
  readBody,
  readQuery,
  userRules,
  passwordRule,
  nameRule,
  stringArrayRule,
  trim,
  listRules,
  listOptions,
  listPage,
  searchPattern,
};
