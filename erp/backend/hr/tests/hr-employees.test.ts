import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addEmployee, cleanUp, employment, setup, signUpHr, start, type Hr, type Setup } from "./helpers";

let a: Hr;
let s: Setup;

async function sheet(headers: string[], rows: string[][]) {
  const book = new ExcelJS.Workbook();
  const page = book.addWorksheet("x");
  [headers, ...rows].forEach((r) => page.addRow(r));
  return { fileName: "employees.xlsx", data: Buffer.from(await book.xlsx.writeBuffer()).toString("base64") };
}

beforeAll(async () => {
  await start();
  a = await signUpHr();
  s = await setup(a);
});
afterAll(cleanUp);

describe("a new HR company", () => {
  it("starts with no data, with defaults ready and every permission for its owner", async () => {
    const fresh = await signUpHr();
    expect((await fresh.get("/employees").expect(200)).body.data).toEqual([]);
    const meta = (await fresh.get("/meta").expect(200)).body.data;
    expect(meta.permissions).toContain("medical.edit");
    expect(meta.timeZone).toBe("Asia/Karachi");
    const dashboard = (await fresh.get("/dashboard").expect(200)).body.data;
    expect(dashboard.overview).toEqual({ total: 0, online: 0, onLeave: 0, late: 0 });
    expect(dashboard.pending).toEqual({ leaves: 0, toil: 0, overtime: 0, expenses: 0 });
    expect((await fresh.get("/leave-periods")).body.data).toHaveLength(1);
    expect((await fresh.get("/work-policies")).body.data).toHaveLength(1);
  });

  it("refuses a second company of the same name", async () => {
    await a.agent.post("/api/v1/hr/companies").set("x-csrf-token", a.csrf).send({ name: "arzen  hr" }).expect(409);
    const list = (await a.agent.get("/api/v1/hr/companies").expect(200)).body.data;
    expect(list).toHaveLength(1);
  });
});

describe("employees", () => {
  let first: string;

  it("adds an employee from a name alone", async () => {
    const res = await a.post("/employees", { firstName: "Sara", lastName: "Ali" }).expect(201);
    first = res.body.data.id;
    expect(res.body.data.code).toBe("EMP0001");
    const row = (await a.get("/employees")).body.data[0];
    expect(row).toMatchObject({ preferredName: "Sara Ali", status: "ACTIVE", online: false });
    expect(row.payrollMissing.length).toBeGreaterThan(0);
    await a.post("/employees", { firstName: "", lastName: "Ali" }).expect(400);
    await a.post("/employees", { firstName: "Sara", lastName: "Ali", companyId: a.companyId }).expect(400);
  });

  it("is the same record payroll sees, and payroll skips it until it is complete", async () => {
    const payroll = (await a.payroll.get("/employees").expect(200)).body.data;
    expect(payroll.map((e: { id: string }) => e.id)).toContain(first);
    const run = (await a.payroll.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    expect((await a.payroll.get(`/runs/${run}/eligible`).expect(200)).body.data).toEqual([]);
    const skipped = (await a.payroll.get(`/runs/${run}/skipped`).expect(200)).body.data;
    expect(skipped).toHaveLength(1);
    expect(skipped[0].id).toBe(first);
    await a.payroll.del(`/runs/${run}`).expect(200);
  });

  it("enters payroll once employment and a basic salary are filled in", async () => {
    await a.put(`/employees/${first}/employment`, employment(s, { joiningDate: "2026-01-01" })).expect(200);
    const current = (await a.payroll.get(`/employees/${first}`).expect(200)).body.data;
    const basic = (await a.payroll.get("/components")).body.data.find((c: { code: string }) => c.code === "E001");
    await a.payroll.put(`/employees/${first}`, {
      firstName: "Sara", lastName: "Ali", gender: "Female", dateOfBirth: "1992-04-05", departmentId: current.departmentId, designationId: current.designationId,
      netSalaryAccountId: current.netSalaryAccountId, joiningDate: "2026-01-01", payrollStartDate: "2026-01-01", status: "ACTIVE",
      incomeTax: true, eobi: false, socialSecurity: false, providentFund: false, taxMonthlyOnly: false,
      components: [{ componentId: basic.id, unit: "1", rate: "100000" }],
    }).expect(200);
    const run = (await a.payroll.post("/runs", { month: "2026-07" }).expect(201)).body.data.id;
    const eligible = (await a.payroll.get(`/runs/${run}/eligible`)).body.data;
    expect(eligible.map((e: { id: string }) => e.id)).toEqual([first]);
    await a.payroll.post(`/runs/${run}/employees`, { employeeIds: [first] }).expect(201);
    await a.payroll.post(`/runs/${run}/calculate`).expect(200);
    await a.payroll.del(`/runs/${run}`).expect(200);
  });

  it("keeps reference numbers and work emails unique", async () => {
    const second = (await a.post("/employees", { firstName: "Bilal", lastName: "Ahmed" }).expect(201)).body.data.id;
    await a.put(`/employees/${first}/personal`, { firstName: "Sara", lastName: "Ali", externalCode: "R-1", email: "sara@example.com", workNo: "123" }).expect(200);
    await a.put(`/employees/${second}/personal`, { firstName: "Bilal", lastName: "Ahmed", externalCode: "r-1" }).expect(409);
    await a.put(`/employees/${second}/personal`, { firstName: "Bilal", lastName: "Ahmed", email: "SARA@example.com" }).expect(409);
    expect((await a.get(`/employees/${first}`)).body.data.personal).toMatchObject({ workNo: "123", externalCode: "R-1" });
  });

  it("validates the employment tab", async () => {
    await a.put(`/employees/${first}/employment`, employment(s, { status: "INACTIVE" })).expect(400);
    await a.put(`/employees/${first}/employment`, employment(s, { leaveApproverIds: [first] })).expect(400);
    await a.put(`/employees/${first}/employment`, employment(s, { teamId: s.departmentId })).expect(400);
  });

  it("imports all rows or none", async () => {
    const before = (await a.get("/employees")).body.data.length;
    const bad = await sheet(["First Name", "Last Name", "Ref No."], [["Good", "Row", "R-9"], ["", "NoName", ""]]);
    const checked = (await a.post("/employees/import", { ...bad, validateOnly: false }).expect(200)).body.data;
    expect(checked).toMatchObject({ total: 2, valid: 1, invalid: 1, imported: 0 });
    expect((await a.get("/employees")).body.data).toHaveLength(before);
    const good = await sheet(["First Name", "Last Name", "Joining Date"], [["Hina", "Shah", "01/02/2025"]]);
    expect((await a.post("/employees/import", good).expect(200)).body.data.imported).toBe(1);
    expect((await a.get("/employees")).body.data).toHaveLength(before + 1);
  });

  it("deletes an employee without history and keeps one with it", async () => {
    const temporary = await addEmployee(a, s, "Temp");
    await a.del(`/employees/${temporary}`).expect(200);
    await a.get(`/employees/${temporary}`).expect(404);
    const kept = await addEmployee(a, s, "Kept");
    await a.post("/overtime", { employeeId: kept, fromDate: "2026-02-02", toDate: "2026-02-02", requestedHours: 2, requestedMinutes: 0 }).expect(201);
    const refused = await a.del(`/employees/${kept}`).expect(409);
    expect(refused.body.message).toContain("overtime");
  });
});

describe("profile records", () => {
  let employee: string;
  beforeAll(async () => {
    employee = await addEmployee(a, s, "Records");
  });

  it("mirrors the active bank record onto the payroll row", async () => {
    const bank = (over: object) => ({ paymentMethod: "Bank Transfer", bankName: "Meezan", accountTitle: "Records", accountNumber: "111", ...over });
    await a.post(`/employees/${employee}/records/bank`, bank({})).expect(201);
    await a.post(`/employees/${employee}/records/bank`, bank({ accountNumber: "222" })).expect(201);
    const rows = (await a.get(`/employees/${employee}/records/bank`)).body.data;
    expect(rows.map((r: { status: string }) => r.status).sort()).toEqual(["Active", "Inactive"]);
    expect((await a.payroll.get(`/employees/${employee}`)).body.data.accountNumber).toBe("222");
  });

  it("adds contributions up exactly", async () => {
    const options = (await a.get("/options")).body.data;
    await a.post(`/employees/${employee}/records/membership`, {
      institute: "ICAP", frequency: options.lists.frequency[0].name, eeContribution: "0.10", erContribution: "0.20",
    }).expect(201);
    expect((await a.get(`/employees/${employee}/records/membership`)).body.data[0].totalContribution).toBe("0.30");
  });

  it("links appraisal, objective and deliverable, and protects parents", async () => {
    const options = (await a.get("/options")).body.data;
    const appraisal = (await a.post(`/employees/${employee}/records/appraisal`, {
      type: options.lists.appraisal_type[0].name, date: "2026-03-01", reviewerId: employee, location: "Office",
    }).expect(201)).body.data.id;
    await a.post(`/employees/${employee}/records/objective`, {
      title: "Ship", dueDate: "2026-06-01", parentId: employee, state: options.lists.objective_state[0].name,
    }).expect(400);
    await a.post(`/employees/${employee}/records/objective`, {
      title: "Ship", dueDate: "2026-06-01", parentId: appraisal, state: options.lists.objective_state[0].name,
    }).expect(201);
    await a.del(`/employees/${employee}/records/appraisal/${appraisal}`).expect(409);
  });

  it("terminates through payroll's status and reverses when the record is removed", async () => {
    const options = (await a.get("/options")).body.data;
    const reason = options.lists.termination_reason_type[0].name;
    const id = (await a.post(`/employees/${employee}/records/termination`, { endDate: "2026-05-31", reason }).expect(201)).body.data.id;
    expect((await a.get(`/employees/${employee}`)).body.data.status).toBe("TERMINATED");
    await a.del(`/employees/${employee}/records/termination/${id}`).expect(200);
    expect((await a.get(`/employees/${employee}`)).body.data.status).toBe("ACTIVE");
  });

  it("refuses unknown tabs", async () => {
    await a.get(`/employees/${employee}/records/nonsense`).expect(404);
    await a.get(`/employees/${employee}/records/__proto__`).expect(404);
  });
});
