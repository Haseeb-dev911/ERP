import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../payroll/tests/helpers";
import { addEmployee, cleanUp, giveAccess, newUser, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

// The smallest files that start the way a PNG and a JPEG do.
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 4, 5, 6]);
const url = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString("base64")}`;

let a: Hr;
let b: Hr;
let s: Setup;
let employee: string;
let colleague: string;

const photoRows = (ownerId: string) => prisma.hrFile.count({ where: { ownerType: "photo", ownerId } });

beforeAll(async () => {
  await start();
  a = await signUpHr();
  b = await signUpHr();
  s = await setup(a);
  employee = await addEmployee(a, s, "Sana");
  colleague = await addEmployee(a, s, "Bilal");
});
afterAll(cleanUp);

describe("profile photo", () => {
  it("is saved, replaced, served and removed", async () => {
    expect((await a.get(`/employees/${employee}`).expect(200)).body.data.photoId).toBeNull();
    await a.get(`/employees/${employee}/photo`).expect(404);

    const first = (await a.put(`/employees/${employee}/photo`, { image: url("image/png", PNG) }).expect(200)).body.data.photoId;
    const served = await a.get(`/employees/${employee}/photo`).expect(200);
    expect(served.headers["content-type"]).toContain("image/png");
    expect(served.headers["cache-control"]).toContain("no-store");
    expect(Buffer.from(served.body).equals(PNG)).toBe(true);
    expect((await a.get(`/employees/${employee}`).expect(200)).body.data.photoId).toBe(first);

    const second = (await a.put(`/employees/${employee}/photo`, { image: url("image/jpeg", JPEG) }).expect(200)).body.data.photoId;
    expect(second).not.toBe(first);
    expect(await photoRows(employee)).toBe(1);

    // A photo is not reachable as an ordinary attachment.
    await a.get(`/files/${second}`).expect(404);
    await a.del(`/files/${second}`).expect(404);

    await a.del(`/employees/${employee}/photo`).expect(200);
    expect(await photoRows(employee)).toBe(0);
  });

  it("refuses what is not a PNG or JPEG, and another company's employee", async () => {
    await a.put(`/employees/${employee}/photo`, { image: url("image/png", JPEG) }).expect(400);
    await a.put(`/employees/${employee}/photo`, { image: url("image/svg+xml", Buffer.from("<svg/>")) }).expect(400);
    await a.put(`/employees/${employee}/photo`, { image: "https://example.com/me.png" }).expect(400);
    await a.put(`/employees/${employee}/photo`, { image: url("image/png", Buffer.concat([PNG, Buffer.alloc(1024 * 1024)])) }).expect(400);
    await b.put(`/employees/${employee}/photo`, { image: url("image/png", PNG) }).expect(404);
    await b.get(`/employees/${employee}/photo`).expect(404);
    expect(await photoRows(employee)).toBe(0);
  });

  it("lets an employee change only their own, and goes when the employee is deleted", async () => {
    await a.put(`/employees/${colleague}/photo`, { image: url("image/png", PNG) }).expect(200);
    const sana = await giveAccess(a, employee, "EMPLOYEE");
    await sana.put("/me/photo", { image: url("image/jpeg", JPEG) }).expect(200);
    expect((await sana.get("/me").expect(200)).body.data.photoId).toBeTruthy();
    expect(Buffer.from((await sana.get("/me/photo").expect(200)).body).equals(JPEG)).toBe(true);
    // The HR routes are not theirs, for their own record or anyone else's.
    await sana.get(`/employees/${colleague}/photo`).expect(403);
    await sana.put(`/employees/${colleague}/photo`, { image: url("image/png", PNG) }).expect(403);

    await a.del(`/employees/${colleague}`).expect(200);
    expect(await photoRows(colleague)).toBe(0);
    expect(await photoRows(employee)).toBe(1);
  });
});

describe("my profile", () => {
  it("changes only the signed-in person's name", async () => {
    const user = await newUser();
    const patch = (body: object) => user.agent.patch("/api/v1/auth/me").set("x-csrf-token", user.csrf).send(body);
    expect((await patch({ name: "  Haroon Raza  " }).expect(200)).body.data.user).toMatchObject({ name: "Haroon Raza", email: user.email });
    expect((await user.agent.get("/api/v1/auth/me").expect(200)).body.data.user.name).toBe("Haroon Raza");
    await patch({ name: "H" }).expect(400);
    await patch({ name: "Haroon Raza", email: "someone@example.com" }).expect(400);
    await user.agent.patch("/api/v1/auth/me").send({ name: "No token" }).expect(403);
  });
});

describe("bulk delete of company documents", () => {
  it("deletes all of the chosen ones, or none", async () => {
    const add = async (c: Hr, title: string) => (await c.post("/documents", { title, type: "Policy" }).expect(201)).body.data.id as string;
    const one = await add(a, "Leave policy");
    const two = await add(a, "Travel policy");
    const other = await add(b, "Their policy");
    await a.post("/files", { ownerType: "document", ownerId: one, name: "leave.txt", data: Buffer.from("text").toString("base64") }).expect(201);

    await a.post("/documents/delete", { ids: [one, other] }).expect(404);
    await a.post("/documents/delete", { ids: [] }).expect(400);
    expect((await a.get("/documents").expect(200)).body.data).toHaveLength(2);

    expect((await a.post("/documents/delete", { ids: [one, two] }).expect(200)).body.data).toEqual({ deleted: 2 });
    expect((await a.get("/documents").expect(200)).body.data).toHaveLength(0);
    expect(await prisma.hrFile.count({ where: { ownerType: "document", ownerId: one } })).toBe(0);
    expect((await b.get("/documents").expect(200)).body.data).toHaveLength(1);
  });
});

describe("assigning a work policy", () => {
  it("puts the chosen employees on it, and only this company's", async () => {
    const policy = (await a.post("/work-policies", { name: "Evening", type: "FIXED", days: Array(7).fill({ working: true, start: "14:00", end: "22:00", breakMinutes: 30 }) }).expect(201)).body.data.id;
    const theirs = await addEmployee(b, await setup(b), "Outsider");
    const bare = (await a.post("/employees", { firstName: "New", lastName: "Starter" }).expect(201)).body.data.id;

    await a.post(`/work-policies/${policy}/employees`, { employeeIds: [employee, theirs] }).expect(400);
    await b.post(`/work-policies/${policy}/employees`, { employeeIds: [theirs] }).expect(404);
    expect((await a.post(`/work-policies/${policy}/employees`, { employeeIds: [employee, bare] }).expect(200)).body.data).toEqual({ assigned: 2 });

    const now = (await a.get("/work-policies/assignments").expect(200)).body.data as { id: string; workPolicyId: string | null }[];
    for (const id of [employee, bare]) expect(now.find((e) => e.id === id)!.workPolicyId).toBe(policy);
    expect(now.some((e) => e.id === theirs)).toBe(false);
    // Nothing else about the employee changed.
    expect((await a.get(`/employees/${employee}`).expect(200)).body.data.employment.joiningDate).toBe("2024-01-01");
  });
});

describe("content settings", () => {
  it("keeps the names and order a company chose", async () => {
    const content = { employees: ["refNo"], leaves: [], expenses: [], tabs: [], labels: { "employees.mobile": "Phone" }, order: { employees: ["email", "mobile"] } };
    await a.patch("/settings", { content }).expect(200);
    expect((await a.get("/meta").expect(200)).body.data.content).toMatchObject(content);
    expect((await b.get("/meta").expect(200)).body.data.content.labels ?? {}).toEqual({});
    await a.patch("/settings", { content: { ...content, labels: { "employees.mobile": "x".repeat(41) } } }).expect(400);
    await a.patch("/settings", { content: { ...content, order: { unknown: [] } } }).expect(400);
  });
});
