# Payroll Security

Global rules: [erp/docs/SECURITY.md](../../../docs/SECURITY.md). Payroll specifics:
- Salary, CNIC and bank details are sensitive: never logged; changes audited.
- Payslips, logos and signatures are served only through authorized endpoints, never public URLs.
- Approve, reopen and delete are permissioned, transactional and audited.
- Imports: size and row limits, all-or-nothing, every referenced code checked against the same company.
- Exports need the export permission, neutralize spreadsheet formulas and are audited.
- Uploaded images are checked by content; imports are size and row limited and all-or-nothing.
