window.ASM8_CONFIG = {
  API_BASE: ["localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "http://localhost:3001/api/v1"
    : "https://asm8-rbac-sonsocoding.onrender.com/api/v1",
};
