import type { FieldSpec } from "../../shared/fields";

export const LEAVE_POLICY_FIELDS: FieldSpec[] = [
  { name: "category", label: "Leave Category", type: "select", options: ["ANNUAL", "CASUAL", "SICK", "OTHER"], required: true },
  { name: "name", label: "Policy Name", required: true, max: 80 },
  { name: "policyCode", label: "Policy Code", required: true, max: 20 },
  { name: "allowance", label: "Leave Allowance (days)", type: "decimal", required: true },
  { name: "countBasis", label: "Count Basis", type: "select", options: ["WORKING", "CALENDAR"], required: true },
  { name: "active", label: "Active", type: "checkbox" },
  { name: "overBooking", label: "Over Booking Allowed", type: "checkbox" },
  { name: "hrOnly", label: "HR Only Leave", type: "checkbox" },
  { name: "allowDuringProbation", label: "Allow During Probation", type: "checkbox" },
  { name: "certificateAfterDays", label: "Certificate required after (days)", type: "integer", max: 366 },
  { name: "minServiceMonths", label: "Minimum service (months)", type: "integer", max: 600 },
  { name: "description", label: "Description", type: "textarea" },
];

/** Recorded for later: FastHR's formulas for these were not observed, so balances ignore them. */
export const LEAVE_RULE_FIELDS: FieldSpec[] = [
  { name: "prorated", label: "Is Prorated", type: "checkbox" },
  { name: "progressive", label: "Is Progressive Policy", type: "checkbox" },
  { name: "carryForward", label: "Is Carry Forward", type: "checkbox" },
  { name: "prorationBasis", label: "Proration Basis", type: "select", options: ["None", "Monthly", "Daily"] },
  { name: "prorationRounding", label: "Proration Rounding", type: "select", options: ["None", "Up", "Down", "Nearest Half", "Decimals"] },
  { name: "carryForwardLimit", label: "Maximum carried forward (days)", type: "decimal" },
  { name: "carryForwardExpiryMonths", label: "Carried days expire after (months)", type: "integer", max: 60 },
];

export const HOLIDAY_FIELDS: FieldSpec[] = [
  { name: "calendarId", label: "Calendar", type: "select", source: "list:calendar", required: true },
  { name: "name", label: "Holiday Name", required: true, max: 100 },
  { name: "fromDate", label: "From Date", type: "date", required: true },
  { name: "toDate", label: "To Date", type: "date", required: true },
];

export const LOCATION_FIELDS: FieldSpec[] = [
  { name: "name", label: "Name", required: true, max: 80 },
  { name: "radius", label: "Radius (Meter)", type: "select", options: ["50", "75", "100"], required: true },
  { name: "latitude", label: "Latitude", required: true, max: 12 },
  { name: "longitude", label: "Longitude", required: true, max: 12 },
  { name: "description", label: "Description", type: "textarea" },
];

export const EXPENSE_TYPE_FIELDS: FieldSpec[] = [
  { name: "name", label: "Name", required: true, max: 80 },
  { name: "description", label: "Description", type: "textarea" },
  { name: "active", label: "Active", type: "checkbox" },
];

export const EXPENSE_TAG_FIELDS: FieldSpec[] = [
  { name: "typeId", label: "Expense Type", type: "select", required: true, source: "list:expense_typeId" },
  { name: "name", label: "Name", required: true, max: 80 },
  { name: "detail", label: "Detail", type: "textarea" },
];
