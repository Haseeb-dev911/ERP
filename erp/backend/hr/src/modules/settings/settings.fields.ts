import type { FieldSpec } from "../../shared/fields";
import { BASES, ROUNDING } from "../leave/entitlement";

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

/** How the allowance is worked out and limited. See leave/entitlement.ts. */
export const LEAVE_RULE_FIELDS: FieldSpec[] = [
  { name: "prorated", label: "Is Prorated", type: "checkbox" },
  { name: "prorationBasis", label: "Proration Basis", type: "select", options: BASES },
  { name: "prorationRounding", label: "Proration Rounding", type: "select", options: ROUNDING },
  { name: "prorationDecimals", label: "Decimal places", type: "integer", max: 2 },
  { name: "progressive", label: "Is Progressive Policy", type: "checkbox" },
  { name: "carryForward", label: "Carry unused days forward", type: "checkbox" },
  { name: "carryForwardLimit", label: "Maximum carried forward (days)", type: "decimal" },
  { name: "carryForwardNegative", label: "Carry a shortfall forward", type: "checkbox" },
  { name: "negativeCarryForwardLimit", label: "Maximum shortfall carried (days)", type: "decimal" },
  { name: "carryForwardExpiryMonths", label: "Carried days expire after (months)", type: "integer", max: 60 },
  { name: "lifetimeLimit", label: "Has Lifetime Limit", type: "checkbox" },
  { name: "lifetimeCount", label: "Lifetime limit", type: "integer", max: 10_000 },
  { name: "lifetimeUnit", label: "Limit counted in", type: "select", options: ["Requests", "Days"] },
  { name: "repeatWaitMonths", label: "Wait before it can be taken again (months)", type: "integer", max: 600 },
  { name: "repeatWaitBasis", label: "Wait is counted from", type: "select", options: ["From Date", "To Date"] },
  { name: "limitScope", label: "Limit applies to", type: "select", options: ["Self", "Group"] },
  { name: "limitGroup", label: "Limit group name", max: 40 },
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
