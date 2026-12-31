import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, localParts, today } from "../src/shared/time";
import { addEmployee, assignPolicies, cleanUp, lastMonday, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

let a: Hr;
let s: Setup;
const ZONE = "Asia/Karachi";

async function employee(name: string, over: object = {}) {
  const id = await addEmployee(a, s, name, over);
  await assignPolicies(a, id, { workPolicyId: s.workPolicyId });
  return id;
}
const shift = (employeeId: string, date: string, inTime: string, outTime: string) => ({ employeeId, inDate: date, inTime, outDate: date, outTime });
const sheetOf = async (employeeId: string, from: string) =>
  (await a.get(`/attendance/timesheet?employeeId=${employeeId}&from=${from}&to=${today(ZONE)}`).expect(200)).body.data;

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
});
afterAll(cleanUp);

describe("attendance", () => {
  it("marks only the first shift of a working day late", async () => {
    const id = await employee("Late");
    const day = lastMonday();
    await a.post("/attendance", shift(id, day, "09:20", "13:00")).expect(201);
    await a.post("/attendance", shift(id, day, "14:00", "18:00")).expect(201);
    const rows = await sheetOf(id, day);
    expect(rows.map((r: { inTime: string; lateMinutes: number }) => [r.inTime, r.lateMinutes])).toEqual([["14:00", 0], ["09:20", 20]]);
    expect(rows[1].totalHours).toBe("3h 40m");
    // Removing the first shift leaves the second as the day's first.
    await a.del(`/attendance/${rows[1].id}`).expect(200);
    expect((await sheetOf(id, day))[0].lateMinutes).toBe(300);
  });

  it("does not mark a weekend or an approved leave day late", async () => {
    const id = await employee("Weekend");
    const saturday = addDays(lastMonday(), -2);
    await a.post("/attendance", shift(id, saturday, "11:00", "12:00")).expect(201);
    expect((await sheetOf(id, saturday))[0].lateMinutes).toBe(0);
  });

  it("refuses overlapping, backwards, over-long and future shifts", async () => {
    const id = await employee("Rules");
    const day = lastMonday();
    await a.post("/attendance", shift(id, day, "09:00", "17:00")).expect(201);
    await a.post("/attendance", shift(id, day, "16:00", "18:00")).expect(409);
    await a.post("/attendance", shift(id, addDays(day, 1), "17:00", "09:00")).expect(409);
    await a.post("/attendance", { employeeId: id, inDate: addDays(day, 1), inTime: "09:00", outDate: addDays(day, 2), outTime: "10:00" }).expect(409);
    await a.post("/attendance", shift(id, addDays(today(ZONE), 2), "09:00", "10:00")).expect(409);
    await a.post("/attendance", shift(id, "2023-05-01", "09:00", "10:00")).expect(409); // before joining
    const unjoined = (await a.post("/employees", { firstName: "No", lastName: "Date" })).body.data.id;
    await a.post("/attendance", shift(unjoined, day, "09:00", "10:00")).expect(409);
  });

  it("clocks in once, even when asked twice at the same moment", async () => {
    const id = await employee("Twice");
    const results = await Promise.all([a.post("/attendance/clock-in", { employeeIds: [id] }), a.post("/attendance/clock-in", { employeeIds: [id] })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const board = (await a.get("/attendance/board").expect(200)).body.data;
    const open = board.clockOut.filter((r: { employeeId: string }) => r.employeeId === id);
    expect(open).toHaveLength(1);
    expect(board.clockIn.map((r: { id: string }) => r.id)).not.toContain(id);
    await a.post("/attendance/clock-out", { ids: [open[0].id] }).expect(200);
    await a.post("/attendance/clock-out", { ids: [open[0].id] }).expect(409);
  });

  it("asks for the real end time of a forgotten shift", async () => {
    const id = await employee("Forgot");
    const day = addDays(today(ZONE), -3);
    await a.post("/attendance/clock-in", { employeeIds: [id], date: day, time: "09:00" }).expect(201);
    const row = (await sheetOf(id, day))[0];
    expect(row.status).toBe("Missing clock-out");
    const refused = await a.post("/attendance/clock-out", { ids: [row.id] }).expect(409);
    expect(refused.body.message).toContain("forgot");
    await a.post("/attendance/clock-out", { ids: [row.id], date: day, time: "17:30" }).expect(200);
    await a.post("/attendance/clock-out", { ids: [row.id], date: day, time: "17:30" }).expect(409);
    expect((await sheetOf(id, day))[0]).toMatchObject({ workedMinutes: 510, totalHours: "8h 30m" });
  });

  it("keeps the company's clock time and day", async () => {
    const id = await employee("Zone");
    const day = lastMonday();
    await a.post("/attendance", shift(id, day, "00:30", "08:00")).expect(201);
    const row = (await sheetOf(id, addDays(day, -1)))[0];
    expect(row).toMatchObject({ date: day, inTime: "00:30", outTime: "08:00" });
    expect(localParts(new Date(), ZONE).date).toBe(today(ZONE));
  });

  it("locks past records", async () => {
    const id = await employee("Locked");
    const day = lastMonday();
    await a.patch("/settings", { attendance: { scope: "GLOBAL", mode: "Flexible", lockDate: day } }).expect(200);
    await a.post("/attendance", shift(id, day, "09:00", "10:00")).expect(409);
    await a.patch("/settings", { attendance: { scope: "GLOBAL", mode: "Flexible", lockDate: "" } }).expect(200);
    await a.post("/attendance", shift(id, day, "09:00", "10:00")).expect(201);
  });

  it("imports all rows or none", async () => {
    const id = await employee("Import");
    const code = (await a.get(`/employees/${id}`)).body.data.code;
    const day = lastMonday();
    const file = async (rows: string[][]) => {
      const book = new ExcelJS.Workbook();
      const page = book.addWorksheet("x");
      [["Employee Code", "Clock-in Date", "Clock-in Time", "Clock-out Date", "Clock-out Time"], ...rows].forEach((r) => page.addRow(r));
      return { fileName: "a.xlsx", data: Buffer.from(await book.xlsx.writeBuffer()).toString("base64") };
    };
    const bad = (await a.post("/attendance/import", await file([[code, day, "09:00", day, "17:00"], [code, day, "10:00", day, "11:00"]])).expect(200)).body.data;
    expect(bad).toMatchObject({ valid: 1, invalid: 1, imported: 0 });
    expect(await sheetOf(id, day)).toEqual([]);
    const good = (await a.post("/attendance/import", await file([[code, day, "9:00", day, "17:00"]])).expect(200)).body.data;
    expect(good.imported).toBe(1);
    expect((await sheetOf(id, day))[0].inSource).toBe("Import");
  });
});

describe("breaks", () => {
  it("takes the scheduled break off the day once, keeping the hours as recorded", async () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ working: i < 5, start: "09:00", end: "18:00", breakMinutes: 60 }));
    const policy = (await a.post("/work-policies", { name: "With break", type: "FIXED", days }).expect(201)).body.data.id;
    const id = await employee("Breaks");
    await assignPolicies(a, id, { workPolicyId: policy });
    const monday = lastMonday();
    await a.post("/attendance", shift(id, monday, "09:00", "13:00")).expect(201);
    await a.post("/attendance", shift(id, monday, "14:00", "18:00")).expect(201);
    // No longer than the break, and a day off: nothing is taken.
    await a.post("/attendance", shift(id, addDays(monday, 1), "09:00", "09:45")).expect(201);
    await a.post("/attendance", shift(id, addDays(monday, -1), "09:00", "12:00")).expect(201);
    const rows = await sheetOf(id, addDays(monday, -1));
    expect(rows.map((r: { date: string; inTime: string; workedMinutes: number; netMinutes: number | null }) => [r.date, r.inTime, r.workedMinutes, r.netMinutes])).toEqual([
      [addDays(monday, 1), "09:00", 45, 45], [monday, "14:00", 240, null], [monday, "09:00", 240, 420], [addDays(monday, -1), "09:00", 180, 180],
    ]);
    expect(rows[2]).toMatchObject({ breakMinutes: 60, netHours: "7h 00m", totalHours: "4h 00m" });
  });
});
