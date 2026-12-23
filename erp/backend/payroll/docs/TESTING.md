# Payroll Testing

- Engine: table-driven unit tests for each rule, boundaries, negative net, rounding once confirmed.
- Lifecycle: one open run, one run per month, concurrent approve, reopen restores loan and advance balances exactly.
- Snapshots: changing a component or rate does not change approved payslips.
- Authorization and cross-company tests for every endpoint.
- Imports: malformed, oversized, unknown codes, formula cells.
