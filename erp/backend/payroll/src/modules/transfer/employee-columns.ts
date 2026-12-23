/** Import template header -> employee field. Departments and designations may be a code or a name. */
export const EMPLOYEE_COLUMNS: [string, string][] = [
  ["External Code", "externalCode"], ["Title", "title"], ["First Name", "firstName"], ["Last Name", "lastName"],
  ["Father / Spouse Name", "fatherName"], ["CNIC", "cnic"], ["Date of Birth", "dateOfBirth"], ["Gender", "gender"],
  ["Mobile Number", "mobile"], ["Email", "email"], ["Department", "departmentId"], ["Designation", "designationId"],
  ["Joining Date", "joiningDate"], ["Payroll Start Date", "payrollStartDate"], ["Leaving Date", "leavingDate"], ["Base Salary", "baseSalary"],
  ["Late Arrivals Allowed", "lateAllowed"], ["Deduction per Late Arrival", "lateRate"], ["Net Salary Nominal", "netSalaryAccountId"],
  ["Address", "address"], ["Remarks", "remarks"], ["Income Tax Applicable", "incomeTax"], ["EOBI Applicable", "eobi"],
  ["Social Security Applicable", "socialSecurity"], ["Provident Fund Applicable", "providentFund"], ["Tax on Monthly Pay Only", "taxMonthlyOnly"],
  ["NTN", "ntn"], ["EOBI Registration No.", "eobiNumber"], ["Social Security Registration No.", "ssNumber"], ["Work Province", "province"],
  ["Payment Method", "paymentMethod"], ["Bank Name", "bankName"], ["Account Title", "accountTitle"], ["Account Number", "accountNumber"],
  ["IBAN", "iban"], ["Opening Balance Date", "openingTaxDate"], ["Opening Taxable Salary", "openingTaxable"], ["Opening Income Tax Deducted", "openingTax"],
];
export const DATE_FIELDS = ["dateOfBirth", "joiningDate", "payrollStartDate", "leavingDate", "openingTaxDate"];
export const FLAG_FIELDS = ["incomeTax", "eobi", "socialSecurity", "providentFund", "taxMonthlyOnly"];
