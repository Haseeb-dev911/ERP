/**
 * What can be granted to an HR role. The owner of an HR company holds every permission.
 * Grouping and names follow FastHR's HR role screen; job titles never grant anything.
 */
export const PERMISSION_GROUPS = {
  Employees: {
    "employees.view": "View employee list", "employees.add": "Add employees", "employees.edit": "Edit employment and policy",
    "employees.delete": "Delete employees", "employees.import": "Import employees",
  },
  "Employee profile": {
    "profile.view": "View profile tabs", "profile.edit": "Edit profile tabs",
    "bank.view": "View bank details", "bank.edit": "Edit bank details",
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
