import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(5000),
  FRONTEND_URL: z.url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET is missing. Run: npm run secrets"),
  CSRF_SECRET: z.string().min(32, "CSRF_SECRET is missing. Run: npm run secrets"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_TTL: z.string().default("7d"),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(30),
  // One terminal line per API request. Unset: on in development only.
  API_REQUEST_LOGGING: z.enum(["true", "false", ""], 'API_REQUEST_LOGGING must be "true" or "false".').optional(),
  // Optional. Without it (or while Redis is down) every read goes to the database.
  REDIS_URL: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error("Invalid environment: " + parsed.error.issues.map((i) => i.message).join("; "));
}
export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const apiRequestLogging = env.API_REQUEST_LOGGING ? env.API_REQUEST_LOGGING === "true" : env.NODE_ENV === "development";
