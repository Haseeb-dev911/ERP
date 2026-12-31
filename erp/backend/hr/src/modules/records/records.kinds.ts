import type { FieldSpec } from "../../shared/fields";

export interface KindDef {
  label: string;
  fields: FieldSpec[];
  /** Fields shown as the tab's table columns. */
  columns: string[];
  /** Which permission pair guards it. "policy" is readable with the profile and written like employment. */
  access: "profile" | "bank" | "medical" | "policy";
  /** `parentId` must point at a record of this kind. */
  parent?: string;
  files?: boolean;
  /** Created and deleted only. */
  immutable?: boolean;
}

const reminder: FieldSpec[] = [
  { name: "setReminder", label: "Set Reminder", type: "checkbox" },
  { name: "notifyHr", label: "Notify all HR users", type: "checkbox" },
  { name: "reminderDate", label: "Reminder Date", type: "date" },
  { name: "reminderMessage", label: "Reminder Message", wide: true },
];
const notes: FieldSpec = { name: "notes", label: "Notes", type: "textarea" };

/** The stored keys holding pay or cost figures: shown and written only with "salary.view". */
export const moneyKeys = (kind: string, def: KindDef) =>
  [...def.fields.filter((f) => f.type === "money").map((f) => f.name), ...(kind === "membership" ? ["totalContribution"] : [])];

/** The tabs as someone without that permission gets them. */
export const withoutMoney = (kinds: Record<string, KindDef>) =>
  Object.fromEntries(Object.entries(kinds).map(([kind, def]) => {
    const hidden = new Set(moneyKeys(kind, def));
    return [kind, { ...def, fields: def.fields.filter((f) => !hidden.has(f.name)), columns: def.columns.filter((c) => !hidden.has(c)) }];
  }));

/** The profile's list tabs, with the fields observed in FastHR. */
export const KINDS: Record<string, KindDef> = {
  emergency: {
    label: "Emergency Contact", access: "profile", columns: ["name", "mobile", "relation", "primary"],
    fields: [
      { name: "name", label: "Name", required: true }, { name: "mobile", label: "Mobile", required: true, max: 20 },
      { name: "homePhone", label: "Home Phone", max: 20 }, { name: "workPhone", label: "Work Phone", max: 20 },
      { name: "email", label: "Email", type: "email" }, { name: "dateOfBirth", label: "Date of Birth", type: "date" },
      { name: "address", label: "Address", wide: true }, { name: "city", label: "City" }, { name: "country", label: "Country" },
      { name: "zipCode", label: "Zip Code", max: 20 }, { name: "idNumber", label: "ID Number", max: 40 },
      { name: "relation", label: "Relation", type: "select", source: "list:kin_relation", required: true },
      { name: "dependent", label: "Is Dependent", type: "checkbox" }, { name: "primary", label: "Primary Contact", type: "checkbox" },
    ],
  },
  note: {
    label: "Notes", access: "profile", columns: ["note", "date", "setReminder"],
    fields: [
      { name: "note", label: "Note", type: "textarea", required: true }, { name: "date", label: "Date", type: "date", required: true },
      reminder[0]!, reminder[1]!, reminder[2]!,
    ],
  },
  training: {
    label: "Training", access: "profile", columns: ["title", "category", "expiresOn", "outcome", "type", "startDate", "endDate", "status"],
    fields: [
      { name: "title", label: "Training Title", required: true },
      { name: "type", label: "Training Type", type: "select", source: "list:training_type", required: true },
      { name: "structuredUnit", label: "Structured Unit", type: "decimal" }, { name: "unstructuredUnit", label: "Unstructured Unit", type: "decimal" },
      { name: "hours", label: "Hours", type: "decimal" },
      { name: "category", label: "Training Category", type: "select", source: "list:training_category", required: true },
      { name: "status", label: "Training Status", type: "select", source: "list:training_status", required: true },
      { name: "startDate", label: "Start Date", type: "date" }, { name: "endDate", label: "End Date", type: "date" },
      { name: "expiresOn", label: "Expires On", type: "date" },
      { name: "providerType", label: "Provider Type", type: "select", options: ["Internal", "External"] },
      { name: "providerName", label: "Provider Name" },
      { name: "currency", label: "Currency", type: "select", options: ["PKR"], required: true },
      { name: "cost", label: "Training Cost", type: "money" },
      { name: "outcome", label: "Training Outcome", type: "select", options: ["Done", "Ongoing"], required: true },
      notes, ...reminder,
    ],
  },
  membership: {
    label: "Membership", access: "profile", columns: ["institute", "frequency", "eeContribution", "erContribution", "totalContribution"],
    fields: [
      { name: "institute", label: "Institute", required: true },
      { name: "eeContribution", label: "EE Contribution", type: "money" }, { name: "erContribution", label: "ER Contribution", type: "money" },
      { name: "frequency", label: "Frequency", type: "select", source: "list:frequency", required: true }, ...reminder,
    ],
  },
  education: {
    label: "Education", access: "profile", files: true, columns: ["organization", "qualification", "startDate", "endDate"],
    fields: [
      { name: "organization", label: "Organization Name", required: true },
      { name: "qualification", label: "Qualification Type", type: "select", source: "list:qualification_type", required: true },
      { name: "startDate", label: "Start Date", type: "date", required: true }, { name: "endDate", label: "End Date", type: "date", required: true },
      notes,
    ],
  },
  appraisal: {
    label: "Appraisal", access: "profile", columns: ["type", "date", "reviewerId", "completed"],
    fields: [
      { name: "type", label: "Appraisal Type", type: "select", source: "list:appraisal_type", required: true },
      { name: "date", label: "Appraisal Date", type: "date", required: true },
      { name: "reviewerId", label: "Reviewer", type: "select", source: "employee", required: true },
      { name: "location", label: "Location", required: true },
      { name: "employeeSummary", label: "Employee Summary", type: "textarea" }, { name: "reviewerNotes", label: "Reviewer Notes", type: "textarea" },
      { name: "completed", label: "Is Completed", type: "checkbox" }, { name: "recurring", label: "Is Recurring", type: "checkbox" },
    ],
  },
  objective: {
    label: "Objective", access: "profile", parent: "appraisal", columns: ["title", "parentId", "dueDate", "state"],
    fields: [
      { name: "title", label: "Title", required: true }, { name: "dueDate", label: "Due Date", type: "date", required: true },
      { name: "parentId", label: "Appraisal", type: "select", source: "parent", required: true },
      { name: "state", label: "Objective State", type: "select", source: "list:objective_state", required: true },
      { name: "description", label: "Description", type: "textarea" }, notes,
    ],
  },
  deliverable: {
    label: "Deliverable", access: "profile", parent: "objective", columns: ["parentId", "deliveryDate", "status"],
    fields: [
      { name: "parentId", label: "Objective", type: "select", source: "parent", required: true },
      { name: "deliveryDate", label: "Delivery Date", type: "date", required: true },
      { name: "status", label: "Status", required: true },
      { name: "description", label: "Description", type: "textarea" }, notes,
    ],
  },
  medical: {
    label: "Medical Fact", access: "medical", columns: ["factType", "fact", "severity", "actionNeeded"],
    fields: [
      { name: "factType", label: "Fact Type", type: "select", source: "list:medical_fact_type", required: true },
      { name: "fact", label: "Medical Fact", required: true },
      { name: "severity", label: "Fact Severity", type: "select", source: "list:medical_fact_severity", required: true },
      { name: "symptoms", label: "Symptoms", type: "textarea" }, { name: "actionNeeded", label: "Action Needed" },
      { name: "comments", label: "Comments", type: "textarea" },
    ],
  },
  grievance: {
    label: "Grievance", access: "medical", columns: ["incidentOn", "appealStatus", "appealOutcome"],
    fields: [
      { name: "appealStatus", label: "Appeal Status", type: "select", options: ["In Appeal", "Appeal Completed", "No Appeal"], required: true },
      { name: "appealOutcome", label: "Appeal Outcome", type: "select", options: ["Not Upheld", "Partially Upheld", "Upheld"], required: true },
      { name: "incidentOn", label: "Incident On", type: "date", required: true }, { name: "expiresOn", label: "Expired On", type: "date" },
      { name: "description", label: "Description", type: "textarea" },
      { name: "expired", label: "Is Expired", type: "checkbox" }, { name: "closed", label: "Is Closed", type: "checkbox" }, ...reminder,
    ],
  },
  document: {
    label: "Documents", access: "profile", files: true, columns: ["documentType", "checkOn", "issuer", "issuedOn", "idNumber", "expiresOn"],
    fields: [
      { name: "documentType", label: "Document Type", type: "select", source: "list:document_type", required: true },
      { name: "checkOn", label: "Check On", type: "date", required: true }, { name: "issuer", label: "Issuer Name" },
      { name: "idNumber", label: "ID Number", required: true, max: 60 }, { name: "issuedOn", label: "Issued On", type: "date" },
      { name: "expiresOn", label: "Expired On", type: "date" }, ...reminder,
    ],
  },
  equipment: {
    label: "Equipment", access: "profile", files: true, columns: ["name", "equipmentType", "assignedDate", "serialNumber", "returnDate"],
    fields: [
      { name: "name", label: "Name", required: true }, { name: "assignedDate", label: "Assigned Date", type: "date", required: true },
      { name: "equipmentType", label: "Equipment Type", type: "select", source: "list:equipment_type", required: true },
      { name: "serialNumber", label: "Serial #", max: 80 }, { name: "description", label: "Description", type: "textarea" },
      { name: "returnable", label: "Returnable", type: "checkbox" }, { name: "returnDate", label: "Return Date", type: "date" }, ...reminder,
    ],
  },
  previousEmployment: {
    label: "Previous Employment", access: "profile", columns: ["employer", "jobTitle", "startDate", "endDate"],
    fields: [
      { name: "employer", label: "Employer Name", required: true }, { name: "jobTitle", label: "Job Title", required: true },
      { name: "startDate", label: "Start Date", type: "date", required: true }, { name: "endDate", label: "End Date", type: "date", required: true },
      { name: "salary", label: "Salary", type: "money", required: true }, notes,
    ],
  },
  termination: {
    label: "Termination", access: "profile", columns: ["endDate", "reason", "reEngage", "exitInterview"],
    fields: [
      { name: "endDate", label: "End Date", type: "date", required: true },
      { name: "reason", label: "Reason", type: "select", source: "list:termination_reason_type", required: true },
      { name: "reEngage", label: "Suitable for re-engagement", type: "checkbox" },
      { name: "exitInterview", label: "Exit interview performed", type: "checkbox" },
      { name: "detail", label: "Detail", type: "textarea" },
    ],
  },
  bank: {
    label: "Bank Details", access: "bank", columns: ["paymentMethod", "bankName", "accountTitle", "accountNumber", "status"],
    fields: [
      { name: "paymentMethod", label: "Payment Method", type: "select", options: ["Bank Transfer", "Cash", "Cheque"], required: true },
      { name: "bankName", label: "Bank Name", max: 60 }, { name: "accountTitle", label: "Account Title", max: 100 },
      { name: "accountNumber", label: "Account Number / IBAN", max: 40 },
    ],
  },
  policySwap: {
    label: "Policy Swaps", access: "policy", immutable: true, columns: ["category", "oldPolicyId", "newPolicyId", "swapDate"],
    fields: [
      { name: "category", label: "Leave Category", type: "select", options: ["ANNUAL", "CASUAL", "SICK"], required: true },
      { name: "newPolicyId", label: "New Leave Policy", type: "select", source: "policy:any", required: true },
      { name: "swapDate", label: "Swap Date", type: "date", required: true },
    ],
  },
};
