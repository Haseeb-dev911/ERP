import { Router } from "express";
import { withTenant } from "../../../../src/database/prisma";
import { handle, send } from "../../../../src/shared/http";
import { fullName } from "../../shared/employee";
import { EMPLOYEE_PERMISSION_GROUPS, MANAGER_PERMISSION_GROUPS, PERMISSION_GROUPS, type Permission } from "../../shared/permissions";
import { getSettings } from "../../shared/settings";
import { EMPLOYMENT_FIELDS, PERSONAL_FIELDS, POLICY_FIELDS } from "../employees/employees.fields";
import { LISTS } from "../lists/lists.catalogue";
import { listsService, valuesIn } from "../lists/lists.service";
import { KINDS, withoutMoney } from "../records/records.kinds";
import { EXPENSE_TAG_FIELDS, EXPENSE_TYPE_FIELDS, HOLIDAY_FIELDS, LEAVE_POLICY_FIELDS, LEAVE_RULE_FIELDS, LOCATION_FIELDS } from "../settings/settings.fields";

export const metaRouter = Router({ mergeParams: true });

/** What the screens are drawn from: the user's permissions and every form definition. */
metaRouter.get("/meta", handle(async (req, res) => {
  const settings = await withTenant(req.ctx!.companyId, (tx) => getSettings(tx, req.ctx!.companyId));
  send(res, {
    owner: !!req.isOwner,
    permissions: [...req.permissions!],
    permissionGroups: { HR: PERMISSION_GROUPS, MANAGER: MANAGER_PERMISSION_GROUPS, EMPLOYEE: EMPLOYEE_PERMISSION_GROUPS },
    lists: listsService.catalogue(),
    fields: {
      personal: PERSONAL_FIELDS, employment: EMPLOYMENT_FIELDS, policy: POLICY_FIELDS,
      "leave-policies": LEAVE_POLICY_FIELDS, leaveRules: LEAVE_RULE_FIELDS, holidays: HOLIDAY_FIELDS, locations: LOCATION_FIELDS,
      "expense-types": EXPENSE_TYPE_FIELDS, "expense-tags": EXPENSE_TAG_FIELDS,
    },
    kinds: req.permissions!.has("salary.view") ? KINDS : withoutMoney(KINDS),
    leaveTypes: settings.leaveTypes.hr,
    timeZone: settings.timeZone,
    content: settings.content,
  });
}));

/** The permissions whose screens let the user choose or filter by an employee. */
const PICKS_EMPLOYEES: Permission[] = [
  "employees.view", "profile.view", "leaves.view", "leaves.add", "attendance.view", "time.view", "time.add",
  "expenses.view", "expenses.manage", "calendar.view", "kudos.manage", "reports.view",
];

/** Choices for the forms' selects. */
metaRouter.get("/options", handle(async (req, res) => {
  const { companyId } = req.ctx!;
  const picks = PICKS_EMPLOYEES.some((p) => req.permissions!.has(p));
  const claims = req.permissions!.has("expenses.manage");
  send(res, await withTenant(companyId, async (tx) => {
    const employees = !picks ? [] : await tx.employee.findMany({
      where: { companyId }, orderBy: { code: "asc" },
      select: { id: true, code: true, firstName: true, lastName: true, status: true, hrApprovers: { select: { approverId: true, kind: true } } },
    });
    const lists: Record<string, { id: string; name: string; active: boolean }[]> = {};
    for (const list of Object.keys(LISTS)) lists[list] = (await valuesIn(tx, companyId, list)).map(({ id, name, active }) => ({ id, name, active }));
    return {
      employees: employees.map((e) => ({
        id: e.id, code: e.code, name: fullName(e), active: e.status === "ACTIVE",
        expenseApproverId: (claims && e.hrApprovers.find((a) => a.kind === "EXPENSE")?.approverId) || null,
      })),
      lists,
      workPolicies: await tx.hrWorkPolicy.findMany({ where: { companyId }, select: { id: true, name: true, active: true }, orderBy: { name: "asc" } }),
      leavePolicies: await tx.hrLeavePolicy.findMany({ where: { companyId }, select: { id: true, name: true, category: true, active: true }, orderBy: { name: "asc" } }),
      expenseTypes: await tx.hrExpenseType.findMany({
        where: { companyId }, select: { id: true, name: true, active: true, tags: { select: { id: true, name: true }, orderBy: { name: "asc" } } }, orderBy: { name: "asc" },
      }),
    };
  }));
}));
