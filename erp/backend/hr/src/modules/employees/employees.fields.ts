import { TITLES } from "../../../../payroll/src/modules/employees/employees.validation";
import type { FieldSpec } from "../../shared/fields";

/** The Personal, Employment and Policy tabs. */
export const PERSONAL_FIELDS: FieldSpec[] = [
  { name: "title", label: "Title", type: "select", options: TITLES },
  { name: "firstName", label: "First Name", required: true, max: 60 },
  { name: "middleName", label: "Middle Name", max: 60 },
  { name: "lastName", label: "Last Name", required: true, max: 60 },
  { name: "preferredName", label: "Preferred Name", max: 120 },
  { name: "dateOfBirth", label: "Date of Birth", type: "date" },
  { name: "gender", label: "Gender", type: "select", options: ["Male", "Female", "Other"] },
  { name: "externalCode", label: "Ref No.", max: 40 },
  { name: "groupId", label: "Group", type: "select", source: "list:group" },
  { name: "cnic", label: "CNIC", max: 20 },
  { name: "address", label: "Address", max: 300, wide: true },
  { name: "workNo", label: "Work No.", max: 20 },
  { name: "workExt", label: "Work Ext", max: 10 },
  { name: "mobile", label: "Work Mobile", max: 20 },
  { name: "email", label: "Work Email", type: "email" },
  { name: "personalNo", label: "Personal No.", max: 20 },
  { name: "personalMobile", label: "Personal Mobile", max: 20 },
  { name: "personalEmail", label: "Personal Email", type: "email" },
  { name: "maritalStatus", label: "Marital Status", type: "select", source: "list:marital_status" },
  { name: "nationality", label: "Nationality", max: 60 },
  { name: "ethnicity", label: "Ethnicity", type: "select", source: "list:ethnicity" },
  { name: "religion", label: "Religion", type: "select", source: "list:religion" },
];

/** Stored on the shared employee row; the rest of the personal tab is HR's. */
export const PERSONAL_PAYROLL = ["title", "firstName", "lastName", "gender", "dateOfBirth", "externalCode", "cnic", "address", "mobile", "email"] as const;
export const PERSONAL_HR = ["middleName", "preferredName", "groupId"] as const;

export const EMPLOYMENT_FIELDS: FieldSpec[] = [
  { name: "designationId", label: "Job Title", type: "select", source: "list:job_title", required: true },
  { name: "departmentId", label: "Department", type: "select", source: "list:department", required: true },
  { name: "teamId", label: "Team", type: "select", source: "list:team", required: true },
  { name: "locationId", label: "Location", type: "select", source: "list:work_location" },
  { name: "contractType", label: "Contract Type", max: 60 },
  { name: "employeeType", label: "Employee Type", type: "select", source: "list:employee_type" },
  { name: "agency", label: "Agency", max: 100 },
  { name: "joiningDate", label: "Joining Date", type: "date", required: true },
  { name: "probationEndDate", label: "Probation End Date", type: "date" },
  { name: "noticePeriodDays", label: "Notice Period (Days)", type: "integer", max: 365 },
  { name: "employmentStatus", label: "Employment Status", type: "select", source: "list:employment_status" },
  { name: "status", label: "Payroll Status", type: "select", options: ["ACTIVE", "INACTIVE", "TERMINATED"], required: true },
  { name: "leavingDate", label: "Leaving Date", type: "date" },
  { name: "isManager", label: "Is Manager", type: "checkbox" },
];

export const EMPLOYMENT_PAYROLL = ["designationId", "departmentId", "joiningDate", "status", "leavingDate"] as const;

export const POLICY_FIELDS: FieldSpec[] = [
  { name: "workPolicyId", label: "Work Policy", type: "select", source: "policy:work" },
  { name: "annualPolicyId", label: "Annual Leave Policy", type: "select", source: "policy:ANNUAL" },
  { name: "casualPolicyId", label: "Casual Leave Policy", type: "select", source: "policy:CASUAL" },
  { name: "sickPolicyId", label: "Sick Leave Policy", type: "select", source: "policy:SICK" },
  { name: "calendarId", label: "Holiday Calendar", type: "select", source: "list:calendar" },
  { name: "publicHolidayAllowed", label: "Public holidays allowed", type: "checkbox" },
];
