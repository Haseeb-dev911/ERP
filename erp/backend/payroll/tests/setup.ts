import "dotenv/config";
import { randomBytes } from "node:crypto";

// Tests run ONLY against the test database and never fall back to DATABASE_URL.
const url = process.env.ERP_TEST_URL || process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_APP_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to run tests.");
process.env.DATABASE_URL = url;
process.env.NODE_ENV = "test";
process.env.JWT_ACCESS_SECRET ||= randomBytes(48).toString("hex");
process.env.CSRF_SECRET ||= randomBytes(48).toString("hex");
// A separate Redis database, so tests never touch development entries. Cache tests skip without Redis.
process.env.REDIS_URL = process.env.TEST_REDIS_URL || "redis://127.0.0.1:6379/15";
