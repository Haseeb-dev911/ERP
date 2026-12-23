const crud = ["access", "add", "edit", "delete"];

export const PERMISSIONS: Record<string, string[]> = {
  calculation: ["access", "view", "add", "edit", "approve", "reopen", "delete", "export", "print", "bulk_update"],
  advances: ["access", "add", "edit", "view", "delete"],
  loans: ["access", "add", "view", "delete", "close", "repayment", "edit"],
  leaves: ["access", "add", "edit", "delete", "import"],
  employees: ["access", "view", "add", "edit", "delete", "bulk", "import"],
  components_earnings: ["access", "add", "edit"],
  components_deductions: ["access", "add", "edit"],
  components_system: ["access", "edit"],
  accounts: ["access", "add", "edit", "export", "link"],
  departments: crud,
  designations: crud,
  social_security: ["access", "edit"],
  rates: ["access", "edit"],
  business: ["access", "edit"],
  printing: ["access", "add", "edit", "delete", "design", "preview"],
  signature: crud,
  users: crud,
  roles: crud,
  logs: ["access"],
};

export const ALL_PERMISSIONS = Object.entries(PERMISSIONS).flatMap(([resource, actions]) =>
  actions.map((action) => `payroll.${resource}.${action}`)
);
