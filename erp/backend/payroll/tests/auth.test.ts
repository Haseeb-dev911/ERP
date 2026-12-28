import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app, cleanUp, login, newEmail, outbox, PASSWORD, signUp, start } from "./helpers";

beforeAll(start);
afterAll(cleanUp);

const post = (path: string, body: object) => request(app).post(`/api/v1/auth/${path}`).send(body);
const mail = (to: string) => [...outbox].reverse().find((m) => m.to === to)!;
const mailedCode = (to: string) => /Your code: (\d{6})/.exec(mail(to).text)![1]!;
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
type Response = { headers: Record<string, unknown> };
const cookies = (res: Response) => res.headers["set-cookie"] as string[];
const cookie = (res: Response, name: string) => cookies(res).find((c) => c.startsWith(`${name}=`))!.split(";")[0]!;

async function register() {
  const email = newEmail();
  await post("signup", { name: "Code User", email, password: PASSWORD }).expect(201);
  return email;
}

describe("email codes", () => {
  it("verifies with the 6-digit code and signs in", async () => {
    const email = await register();
    expect(mail(email).html).toContain(mailedCode(email));
    await post("signup", { name: "Again", email, password: PASSWORD }).expect(409);
    const res = await post("verify-email", { email, code: mailedCode(email) }).expect(200);
    expect(cookie(res, "erp_access_token")).toBeTruthy();
    await post("verify-email", { email, code: mailedCode(email) }).expect(400);
  });

  it("retires a code after five wrong guesses", async () => {
    const email = await register();
    const code = mailedCode(email);
    for (let i = 0; i < 5; i += 1) await post("verify-email", { email, code: wrong(code) }).expect(400);
    await post("verify-email", { email, code }).expect(400);
  });

  it("resets a password with the code", async () => {
    const email = await register();
    await post("forgot-password", { email }).expect(200);
    await post("reset-password", { email, code: mailedCode(email), password: "brand-new-password" }).expect(200);
    await login(email, "brand-new-password");
  });
});

describe("sessions", () => {
  it("rotates the refresh token and revokes the family on reuse", async () => {
    const email = await register();
    const first = await post("verify-email", { email, code: mailedCode(email) }).expect(200);
    const refresh = (from: Response) => request(app).post("/api/v1/auth/refresh")
      .set("Cookie", [cookie(from, "erp_refresh_token"), cookie(from, "erp_csrf_token")])
      .set("x-csrf-token", cookie(from, "erp_csrf_token").split("=")[1]!);
    const second = await refresh(first).expect(200);
    expect((await refresh(first).expect(401)).body.code).toBe("TOKEN_REUSE_DETECTED");
    await refresh(second).expect(401);
  });

  it("requires the CSRF header on writes", async () => {
    const owner = await signUp();
    const res = await owner.agent.post("/api/v1/companies").send({ name: "No Token" }).expect(403);
    expect(res.body.code).toBe("CSRF_INVALID");
  });

  it("changes a password and ends the other sessions only", async () => {
    const owner = await signUp();
    const other = await login(owner.email);
    await owner.agent.post("/api/v1/auth/change-password").set("x-csrf-token", owner.csrf)
      .send({ currentPassword: PASSWORD, newPassword: "changed-password" }).expect(200);
    await other.agent.post("/api/v1/auth/refresh").set("x-csrf-token", other.csrf).expect(401);
    await owner.agent.post("/api/v1/auth/refresh").set("x-csrf-token", owner.csrf).expect(200);
  });
});
