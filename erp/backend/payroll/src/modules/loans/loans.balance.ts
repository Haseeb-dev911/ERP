import Decimal from "decimal.js";

/** Outstanding = amount - already repaid - later repayments. Derived, never stored. */
export function outstanding(loan: { amount: { toString(): string }; alreadyRepaid: { toString(): string }; repayments: { amount: { toString(): string } }[] }) {
  return loan.repayments.reduce((left, r) => left.minus(r.amount.toString()), new Decimal(loan.amount.toString()).minus(loan.alreadyRepaid.toString()));
}
