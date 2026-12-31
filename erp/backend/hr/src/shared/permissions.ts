/**
 * What can be granted to a role. The owner of an HR company holds every permission.
 * Grouping and names follow FastHR's three role screens; job titles never grant anything.
 * HR, Manager and Employee permissions use separate names, so one can never stand in for another.
 */
export const PERMISSION_GROUPS = {
  Employees: {
    "employees.view": "View employee list", "employees.add": "Add employees", "employees.edit": "Edit employment and policy",
    "employees.delete": "Delete employees", "employees.import": "Import employees",
  },
  "Employee profile": {
    "profile.view": "View profile tabs", "profile.edit": "Edit profile tabs",
    "bank.view": "View bank details", "bank.edit": "Edit bank details",
    "salary.view": "View and edit salary and cost figures",
    "medical.view": "View medical and grievance records", "medical.edit": "Edit medical and grievance records",
  },
  Leaves: { "leaves.view": "View leaves", "leaves.add": "Book leave and adjust balances", "leaves.approve": "Approve, reject and cancel leave", "leaves.delete": "Delete leave" },
  Attendance: { "attendance.view": "View attendance", "attendance.manage": "Clock in or out, add, import and delete records" },
  "TOIL and overtime": { "time.view": "View TOIL and overtime", "time.add": "Add TOIL and overtime", "time.approve": "Approve or reject", "time.delete": "Delete" },
  Expenses: { "expenses.view": "View expenses and claims", "expenses.manage": "Add expenses and submit claims", "claims.approve": "Approve, reject, pay and return claims" },
  "Calendar and kudos": { "calendar.view": "View calendar", "kudos.view": "View kudos", "kudos.manage": "Add, edit and delete kudos" },
  "Company documents": { "documents.view": "View documents", "documents.manage": "Add, edit and delete documents" },
  Reports: { "reports.view": "View reports", "reports.export": "Export and configure reports" },
  Settings: { "settings.view": "View settings", "settings.manage": "Change settings", "roles.manage": "Manage users and roles", "logs.view": "View the activity log (includes payroll, bank and medical activity)" },
} as const;

type Groups = typeof PERMISSION_GROUPS;
export type Permission = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];

export const ALL_PERMISSIONS = Object.values(PERMISSION_GROUPS).flatMap((group) => Object.keys(group)) as Permission[];

/** The Manager side: only ever about the people in the manager's team. */
export const MANAGER_PERMISSION_GROUPS = {
  Team: { "team.employees.view": "View team members", "team.calendar.view": "View team calendar" },
  Leaves: { "team.leaves.view": "View team leave", "team.leaves.add": "Book leave for the team", "team.leaves.approve": "Approve and reject leave" },
  Attendance: { "team.attendance.view": "View team attendance", "team.attendance.clock": "Clock team members in or out" },
  "TOIL and overtime": {
    "team.toil.view": "View TOIL", "team.toil.add": "Add TOIL", "team.toil.approve": "Approve and reject TOIL",
    "team.overtime.view": "View overtime", "team.overtime.add": "Add overtime", "team.overtime.approve": "Approve and reject overtime",
  },
  Expenses: { "team.claims.view": "View team claims", "team.claims.approve": "Approve and reject claims" },
} as const;

/** The Employee side: only ever about the person's own records. */
export const EMPLOYEE_PERMISSION_GROUPS = {
  Attendance: { "self.attendance.view": "View own attendance", "self.attendance.clock": "Clock in and out" },
  Leaves: { "self.leaves.view": "View own leave", "self.leaves.add": "Request leave" },
  "TOIL and overtime": {
    "self.toil.view": "View own TOIL", "self.toil.add": "Request TOIL",
    "self.overtime.view": "View own overtime", "self.overtime.add": "Request overtime",
  },
  Expenses: {
    "self.expenses.view": "View own expenses", "self.expenses.manage": "Add and edit own expenses",
    "self.claims.view": "View own claims", "self.claims.add": "Submit claims",
  },
  Other: { "self.kudos.view": "View kudos", "self.kudos.add": "Give kudos", "self.calendar.view": "View own calendar" },
} as const;

type ManagerGroups = typeof MANAGER_PERMISSION_GROUPS;
type EmployeeGroups = typeof EMPLOYEE_PERMISSION_GROUPS;
export type ManagerPermission = { [G in keyof ManagerGroups]: keyof ManagerGroups[G] }[keyof ManagerGroups];
export type EmployeePermission = { [G in keyof EmployeeGroups]: keyof EmployeeGroups[G] }[keyof EmployeeGroups];

export const MANAGER_PERMISSIONS = Object.values(MANAGER_PERMISSION_GROUPS).flatMap((group) => Object.keys(group)) as ManagerPermission[];
export const EMPLOYEE_PERMISSIONS = Object.values(EMPLOYEE_PERMISSION_GROUPS).flatMap((group) => Object.keys(group)) as EmployeePermission[];

export const PERMISSIONS_OF = { HR: ALL_PERMISSIONS, MANAGER: MANAGER_PERMISSIONS, EMPLOYEE: EMPLOYEE_PERMISSIONS } as const;
