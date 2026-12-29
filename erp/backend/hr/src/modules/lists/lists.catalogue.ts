import { TITLES } from "../../../../payroll/src/modules/employees/employees.validation";

export interface ListDef {
  label: string;
  /** Code prefix, as in DEP-04. */
  prefix: string;
  defaults?: readonly string[];
  /** Values shared with payroll or fixed by it; shown but not editable. */
  system?: readonly string[];
}

/** FastHR's 33 predefined lists. `department` and `job_title` are the payroll departments and designations. */
export const LISTS: Record<string, ListDef> = {
  group: { label: "Group", prefix: "GRP", defaults: ["All"] },
  department: { label: "Department", prefix: "DEP" },
  team: { label: "Team", prefix: "TEA", defaults: ["Default Team"] },
  leave_type: { label: "Leave Type", prefix: "LVT" },
  job_title: { label: "Job Title", prefix: "JOB" },
  employee_type: { label: "Employee Type", prefix: "EMT", defaults: ["Full Time", "Part Time", "Contract Employee", "Intern", "Temporary Employee"] },
  work_location: { label: "Work Location", prefix: "WLC" },
  equipment_type: { label: "Equipment Type", prefix: "EQT", defaults: ["Laptop"] },
  qualification_type: { label: "Qualification Type", prefix: "QLT", defaults: ["Metric", "Intermediate", "Bachelor Degree", "Master Degree"] },
  sick_type: { label: "Sick Type", prefix: "SCK", defaults: ["Inpatient / Hospitalized", "Outpatient / Doctor Visit", "Medical Certificate Provided", "Ongoing / Follow-up"] },
  employment_status: { label: "Employment Status", prefix: "EMS", defaults: ["Active", "Probation", "On Notice", "Suspended", "Contract Ended", "Resigned", "Terminated", "Retired"] },
  document_type: { label: "ID Document Type", prefix: "DOC", defaults: ["ID Card", "Passport", "Driving Licence"] },
  course_type: { label: "Course Type", prefix: "CRS", defaults: ["Webinar", "Seminar", "Workshop", "On-the-Job Training", "Online Course", "External Training", "Internal Training"] },
  gender_type: { label: "Gender Type", prefix: "GEN", system: ["Male", "Female", "Other"] },
  marital_status: { label: "Marital Status", prefix: "MAR", defaults: ["Single", "Married", "Divorced", "Widowed", "Separated"] },
  kin_relation: { label: "Next of Kin Relation", prefix: "KIN", defaults: ["Husband", "Wife", "Brother", "Sister", "Son", "Daughter", "Uncle", "Aunt", "Others"] },
  language: { label: "Language", prefix: "LNG", defaults: ["English", "Urdu"] },
  medical_fact_type: { label: "Medical Fact Type", prefix: "MFT", defaults: ["Allergy"] },
  kudos_type: { label: "Kudos Type", prefix: "KUD", defaults: ["Innovation", "Leadership", "Teamwork", "Outstanding Performance"] },
  project: { label: "Project", prefix: "PRJ" },
  termination_reason_type: { label: "Termination Reason Type", prefix: "TRM", defaults: ["Absenteeism", "Dismissal", "Misconduct", "Redundancy / Layoff", "Medical Reasons", "Performance Issues", "Probation Failure"] },
  training_type: { label: "Training Type", prefix: "TRT", defaults: ["Online Training", "On-the-Job Training", "External Training", "Internal Training"] },
  training_category: { label: "Training Category", prefix: "TRC", defaults: ["Leadership & Management", "Soft Skills", "Technical Skills"] },
  training_status: { label: "Training Status", prefix: "TRS", defaults: ["Planned", "Scheduled", "In Progress", "Completed", "Cancelled", "Postponed"] },
  appraisal_type: { label: "Appraisal Type", prefix: "APR", defaults: ["Interim", "Annual"] },
  objective_state: { label: "Objective State", prefix: "OBJ", defaults: ["Objectives Achievement", "Goals Confirmed", "Objective Completed", "Objectives Approved", "Performance Evaluated"] },
  calendar: { label: "Calendar", prefix: "CAL", defaults: ["Pakistan"] },
  currency: { label: "Currency", prefix: "CUR", system: ["PKR (Pakistani Rupee)"] },
  frequency: { label: "Frequency", prefix: "FRQ", defaults: ["Monthly", "Annually"] },
  medical_fact_severity: { label: "Medical Fact Severity", prefix: "MFS", defaults: ["Critical", "Severe", "Moderate", "Mild", "Minor"] },
  employee_title: { label: "Employee Title", prefix: "TTL", system: TITLES },
  religion: { label: "Religion", prefix: "REL", defaults: ["Islam", "Christianity", "Hinduism", "Sikhism", "Other"] },
  ethnicity: { label: "Ethnicity", prefix: "ETH", defaults: ["Pakistani", "British", "Asian", "Arab", "Other"] },
};

export const code = (prefix: string, n: number) => `${prefix}-${String(n).padStart(2, "0")}`;
