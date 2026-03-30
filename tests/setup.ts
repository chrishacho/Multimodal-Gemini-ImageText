Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL || "file:./dev.db",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
  STORAGE_ROOT: process.env.STORAGE_ROOT || "./storage",
  ENABLE_SQLITE_VEC: process.env.ENABLE_SQLITE_VEC || "true",
  ALLOW_VECTOR_FALLBACK: process.env.ALLOW_VECTOR_FALLBACK || "true",
});
