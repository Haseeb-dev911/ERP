# Integration Strategy

- Cross-module calls go through a service interface exported by the owning module.
- Ownership: HR, employee lifecycle and attendance; Payroll, components, calculations, payslips, payroll transactions; Accounts, ledgers and accounting.
- Module companies are separate. Data crosses them only through an explicit company link approved by the user (future).

## Future points, none built now
| From -> To | Data | Payroll preparation |
|---|---|---|
| HR -> Payroll | employees, leave, late arrivals | core employee identity, leave entry service |
| Payroll -> Accounts | approved payroll journal | journal lines built from component nominal accounts |
| Accounts -> Payroll | chart of accounts (Link & Sync) | nullable external account reference; button disabled |
