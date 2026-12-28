import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

// No database is needed: every request here is answered before a query.
async function load(logging: string, nodeEnv = "test") {
  vi.resetModules();
  vi.stubEnv("API_REQUEST_LOGGING", logging);
  vi.stubEnv("NODE_ENV", nodeEnv);
  const { createApp } = await import("../../src/app");
  const { cache } = await import("../../src/infrastructure/cache/cache.service");
  return { app: createApp(), cache };
}

const logged = () => {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a) => void lines.push(a.join(" ")));
  return () => lines.filter((l) => l.startsWith("[API]"));
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("API request logging", () => {
  it("writes one line per request, including ones rejected before routing", async () => {
    const { app, cache } = await load("true");
    const lines = logged();
    const bad = await request(app).post("/api/v1/auth/login").set("content-type", "application/json").send("{\"password\":").expect(400);
    await request(app).post("/api/v1/companies").send({ name: "x" }).expect(403);
    await request(app).post("/api/v1/auth/login").set("origin", "http://evil.example").send({}).expect(403);
    await request(app).get("/api/v1/nope?token=secret-token").set("cookie", "a=secret-cookie").expect(404);
    await request(app).get(`/api/v1/verify/${"ab".repeat(32)}/someone%40example.com`).expect(404);
    await request(app).get("/health").expect(200);

    expect(bad.body).toEqual({ success: false, message: "Malformed JSON.", code: "BAD_REQUEST" });
    expect(bad.headers["x-request-id"]).toMatch(/^[0-9a-f]{12}$/);
    const out = lines();
    expect(out).toHaveLength(5);
    expect(out[0]).toMatch(new RegExp(`^\\[API\\] POST {3}/api/v1/auth/login {3}400 \\| \\d+ms \\| ${bad.headers["x-request-id"]}$`));
    expect(out[3]).toContain("/api/v1/nope   404");
    expect(out[4]).toContain("/api/v1/verify/:redacted/:redacted   404");
    expect(out.join("\n")).not.toMatch(/secret|someone|abab/);
    await cache.close();
  });

  it("logs a request refused by the rate limiter", async () => {
    // Stands in for an exhausted limit, without sending a thousand requests.
    const refuse = (_req: express.Request, res: express.Response) => void res.status(429).json({ code: "RATE_LIMITED" });
    vi.doMock("../../src/middleware/rate-limit", () => ({ globalRateLimiter: refuse, authRateLimiter: refuse, passwordResetRateLimiter: refuse }));
    const { app, cache } = await load("true");
    const lines = logged();
    await request(app).post("/api/v1/auth/login").send({}).expect(429);
    expect(lines()).toEqual([expect.stringContaining(" 429 | ")]);
    vi.doUnmock("../../src/middleware/rate-limit");
    await cache.close();
  });

  it("answers an oversized body with 413", async () => {
    const { app, cache } = await load("true");
    const lines = logged();
    const res = await request(app).post("/api/v1/auth/login").send({ email: "a".repeat(5 * 1024 * 1024) }).expect(413);
    expect(res.body).toEqual({ success: false, message: "The request is too large.", code: "PAYLOAD_TOO_LARGE" });
    expect(lines()).toHaveLength(1);
    await cache.close();
  });

  it.each([
    ["false", "development"],
    ["", "production"],
    ["", "test"],
  ])("is silent with API_REQUEST_LOGGING=%j in %s", async (value, nodeEnv) => {
    const { app, cache } = await load(value, nodeEnv);
    const lines = logged();
    const res = await request(app).get("/api/v1/nope").expect(404);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(lines()).toHaveLength(0);
    await cache.close();
  });

  it("is on in development when unset", async () => {
    const { app, cache } = await load("", "development");
    const lines = logged();
    await request(app).get("/api/v1/nope").expect(404);
    expect(lines()).toHaveLength(1);
    await cache.close();
  });
});

describe("error handler", () => {
  async function answer(error: unknown) {
    const { errorHandler } = await import("../../src/middleware/error-handler");
    const { requestId } = await import("../../src/middleware/request-logger");
    const app = express();
    app.use(requestId);
    app.get("/x", () => { throw error; });
    app.use(errorHandler);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    return { res: await request(app).get("/x"), errors };
  }

  it("answers a lost database with 503 and logs it under the request id", async () => {
    const { res, errors } = await answer(new Error("Connection terminated due to connection timeout"));
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ success: false, message: "The service is temporarily unavailable. Please try again.", code: "SERVICE_UNAVAILABLE" });
    expect(String(errors.mock.calls[0]![0])).toContain(res.headers["x-request-id"]);
  });

  it("hides the details of an unexpected error", async () => {
    const { res, errors } = await answer(new Error("password=hunter2 at db.internal"));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" });
    expect(errors).toHaveBeenCalledOnce();
  });

  it("does not log an expected refusal", async () => {
    const { AppError } = await import("../../src/shared/errors");
    const { res, errors } = await answer(AppError.notFound());
    expect(res.status).toBe(404);
    expect(errors).not.toHaveBeenCalled();
  });
});
