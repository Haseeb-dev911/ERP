import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { today } from "../src/shared/time";
import { addEmployee, assignPolicies, binary, cleanUp, leavePolicy, periodMonday, setup, signUpHr, start, textOf, type Hr, type Setup } from "./helpers";

let a: Hr;
let s: Setup;
let employee: string;
let approver: string;
let claim: string;

const print = async (path: string) => textOf((await binary(a.get(path)).expect(200)).body as Buffer);

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
  approver = await addEmployee(a, s, "Bilal");
  employee = await addEmployee(a, s, "Sana", { expenseApproverIds: [approver] });
  const annual = (await a.post("/leave-policies", leavePolicy()).expect(201)).body.data.id;
  await assignPolicies(a, employee, { workPolicyId: s.workPolicyId, annualPolicyId: annual });
  const day = await periodMonday(a);
  await a.post("/leaves", { employeeId: employee, category: "ANNUAL", fromDate: day, toDate: day, notes: "Family visit" }).expect(201);
  const now = today("Asia/Karachi");
  await a.post("/overtime", { employeeId: employee, fromDate: now, toDate: now, requestedHours: 2, requestedMinutes: 30, detail: "Stock take" }).expect(201);
  await a.post("/toil", { employeeId: employee, fromDate: now, toDate: now, allowance: "1", detail: "Weekend cover" }).expect(201);
  const options = (await a.get("/options").expect(200)).body.data;
  await a.post(`/employees/${employee}/records/equipment`, {
    name: "Laptop 14", assignedDate: now, equipmentType: options.lists.equipment_type[0].name, returnable: true,
  }).expect(201);
  const typeId = (await a.post("/expense-types", { name: "Travel", active: true }).expect(201)).body.data.id;
  const expense = (await a.post("/expenses", { employeeId: employee, typeId, date: now, amount: "1200.50", tax: "0.50" }).expect(201)).body.data.id;
  claim = (await a.post("/claims", { employeeId: employee, managerId: approver, expenseIds: [expense] }).expect(201)).body.data.id;
});
afterAll(cleanUp);

describe("print documents", () => {
  it("prints each of the six with the employee's own entries", async () => {
    const expected: [string, string[]][] = [
      [`/print/employee?employeeId=${employee}`, ["Employee Record", "Sana Khan", "Family visit", "Total Units: 1.00"]],
      [`/print/leave?employeeId=${employee}`, ["Leave Record", "Family visit", "Total Entries: 1"]],
      [`/print/equipment?employeeId=${employee}`, ["Equipment", "Laptop 14", "Returnable Items: 1"]],
      [`/print/overtime?employeeId=${employee}`, ["Overtime", "Stock take", "Total Allowance: 0h 00m", "2h 30m"]],
      [`/print/toil?employeeId=${employee}`, ["Time Off In Lieu", "Weekend cover", "Total Consumed: 0.00"]],
      [`/print/claim?claimId=${claim}`, ["Expense Claim", "1200.50", "Grand Total: 1201.00"]],
    ];
    for (const [path, words] of expected) {
      const text = await print(path);
      for (const word of words) expect(text, path).toContain(word);
    }
  });

  it("follows the default template, and copies and deletes one", async () => {
    const options = (await a.get("/printing/options").expect(200)).body.data;
    expect(options.documents.map((d: { key: string }) => d.key)).toEqual(["employee", "leave", "equipment", "overtime", "toil", "claim"]);
    const settings = options.documents[1].defaults;
    const created = (await a.post("/printing/templates", {
      document: "leave", name: "House style", isDefault: true,
      settings: { ...settings, title: "Holiday Statement", columns: settings.columns.map((c: { key: string }) => ({ ...c, show: c.key === "fromDate" })), footerNote: "Signed off" },
    }).expect(201)).body.data;
    const text = await print(`/print/leave?employeeId=${employee}`);
    expect(text).toContain("Holiday Statement");
    expect(text).toContain("Signed off");
    expect(text).not.toContain("Family visit");
    await a.post(`/printing/templates/${created.id}/copy`).expect(201);
    expect((await a.get("/printing/templates").expect(200)).body.data).toHaveLength(2);
    await a.del(`/printing/templates/${created.id}`).expect(200);
    expect(await print(`/print/leave?employeeId=${employee}`)).toContain("Family visit");
    await binary(a.post("/printing/preview", { document: "claim", settings: options.documents[5].defaults })).expect(200);
  });

  it("keeps to the company and refuses a signature from elsewhere", async () => {
    const other = await signUpHr();
    await other.get(`/print/leave?employeeId=${employee}`).expect(404);
    await other.get(`/print/claim?claimId=${claim}`).expect(404);
    const settings = (await a.get("/printing/options").expect(200)).body.data.documents[0].defaults;
    await a.post("/printing/templates", {
      document: "employee", name: "Borrowed", settings: { ...settings, signatures: [{ show: true, name: "x", label: "y", signatureId: "00000000-0000-4000-8000-000000000000" }] },
    }).expect(400);
    await a.get("/print/payslip").expect(400);
  });
});

describe("report layout", () => {
  it("applies order, hidden columns, decimals and header to the screen and both files", async () => {
    await a.put("/reports/leave/settings", {
      title: "Who was away", order: ["units", "preferredName"], hidden: ["refNo"], columns: { units: { decimals: 1, align: "center", width: 5 } },
      range: "custom",
    }).expect(400);
    await a.put("/reports/leave/settings", {
      title: "Who was away", order: ["units", "preferredName"], hidden: ["refNo"], columns: { units: { decimals: 1, align: "center", width: 5 } },
      grandTotal: false, header: ["businessName"], margins: { top: 20, right: 12, bottom: 12, left: 12 },
    }).expect(200);
    const day = await periodMonday(a);
    const query = `range=custom&from=${day}&to=${day}`;
    const run = (await a.get(`/reports/leave?${query}`).expect(200)).body.data;
    expect(run.columns.map((c: { key: string }) => c.key).slice(0, 4)).toEqual(["serial", "units", "preferredName", "code"]);
    expect(run.columns[1]).toMatchObject({ align: "center", width: 5 });
    expect(run.rows[0].units).toBe("1.0");
    expect(run.totals).toBeNull();
    expect(run.layout.header).toEqual({ business: "Arzen HR", lines: [], logo: false });
    expect(run.layout.margins.top).toBe(20);

    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await binary(a.get(`/reports/leave/export?format=xlsx&${query}`)).expect(200)).body as never);
    const lines: string[] = [];
    book.worksheets[0]!.eachRow((row) => lines.push((row.values as unknown[]).filter((v) => v !== undefined).join("|")));
    expect(lines.slice(0, 2)).toEqual(["Arzen HR", "Who was away"]);
    expect(lines.find((l) => l.startsWith("S.No."))).toContain("S.No.|Unit Consumed|Preferred Name|ID");
    const text = await print(`/reports/leave/export?format=pdf&${query}`);
    expect(text).toContain("Who was away");
    expect(text).toContain("1.0");
    await a.del("/reports/leave/settings").expect(200);
  });
});
