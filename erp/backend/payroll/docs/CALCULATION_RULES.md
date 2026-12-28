# Salary Calculation Rules (Pakistan)

What the system does when you press **Calculate**. Code: `payroll/src/modules/runs/engine.ts`; starting figures: `payroll/src/pakistan.ts`.

> **Check before paying anyone.** The figures were taken in December 2026 from secondary sources (tax and payroll websites), not from the gazette or the Acts. Have an accountant or labour lawyer confirm them. Everything in the tables below can be changed per company under *Tax & statutory rates* and *Social security*.

## 1. Order of calculation
1. Earnings: each component is unit x rate, prorated for mid-month joiners and leavers.
2. Unpaid leave and late deductions.
3. EOBI, social security, provident fund.
4. Income tax.
5. Loan instalments and advances.
6. Net pay = earnings - deductions. Employer contributions are a company cost and never reduce net pay.

Every line is rounded half-up to 2 decimals.

## 2. Joining or leaving during a month
Earnings x (calendar days on the payroll / days in the month). The start is the *payroll start date*; the end is the *leaving date*. Lines you edited by hand in the payroll are not prorated. Fixed deductions are not prorated.

## 3. Unpaid leave
Unpaid days x (monthly earnings / days in the month). Payment of Wages Act 1936, s.9: a deduction for absence is in proportion to the time absent. A company may set a fixed divisor such as 30 or 26 instead of calendar days; check that it does not deduct more than proportionately.

## 4. Late arrivals
Late deduction = the employee's **deduction per extra late arrival** (Rs) x the number of extra late arrivals, where extra = max(0, actual - allowed). Actual is the month's attendance entry; allowed is that entry's figure, or else the employee's. Example: Rs 500 x 3 = Rs 1,500. It is deducted once, on the S009 line, which shows the count and rate.

**It is not capped.** The Payment of Wages Act (s.8) limits fines to 3% of the month's earnings; above that the payroll shows a warning and you decide. The Act also requires an approved notice of finable acts and a chance to explain; the system does not track these.

## 5. Income tax (salaried individuals, s.149)
Tax year 1 July to 30 June. The tax on the estimated year's income is spread over the months left:

`monthly tax = (tax on (income already taxed + this month x months left) - tax already deducted) / months left`

Opening figures entered for an employee count as already taxed. "Tax on monthly pay only" instead uses tax on (this month x 12) / 12.

**Tax year 2026-27** (as reported for the Finance Act 2026):

| Annual taxable income (Rs) | Tax |
|---|---|
| up to 600,000 | 0 |
| 600,001 - 1,200,000 | 1% above 600,000 |
| 1,200,001 - 2,200,000 | 6,000 + 11% above 1,200,000 |
| 2,200,001 - 3,200,000 | 116,000 + 20% above 2,200,000 |
| 3,200,001 - 4,100,000 | 316,000 + 25% above 3,200,000 |
| 4,100,001 - 5,600,000 | 541,000 + 29% above 4,100,000 |
| 5,600,001 - 7,000,000 | 976,000 + 32% above 5,600,000 |
| above 7,000,000 | 1,424,000 + 35% above 7,000,000 |

No surcharge for salaried individuals from 2026-27. Tax year 2025-26 slabs are also loaded (0, 1, 11, 23, 30, 35%); **its 9% surcharge above Rs 10 million is not applied.**

**Taxable income** = earnings ticked "income tax" - unpaid leave - late deduction - pre-tax deductions - medical exemption.
**Medical allowance:** tick the box on the component; it is exempt up to 10% of Basic Salary.

## 6. EOBI
Calculated on the wage base, not on actual salary: employee 1%, employer 5%. Wage base Rs 40,700, so Rs 407 and Rs 2,035. *The 2026-27 notification could not be confirmed; some sources still use Rs 40,000.*

## 7. Provincial social security
Employer only, never deducted from the employee. Wages ticked "social security", up to the ceiling.

| Province | Rate | Ceiling (Rs) | Confidence |
|---|---|---|---|
| Punjab | 6% | 40,000 | Secondary sources |
| Sindh | 6% | 43,000 | Secondary sources |
| Khyber Pakhtunkhwa | 6% | 40,000 | Weak: a single source |
| Islamabad, Balochistan, AJK, Gilgit Baltistan | not set | | Not verified; set them up yourself |

## 8. Minimum wage (warning only)
Punjab 40,000 · Sindh 43,000 · Khyber Pakhtunkhwa 40,000 · Islamabad 40,700. A payslip below the figure for the employee's province shows a warning; pay is not changed. *Sources disagree for Punjab, KP and Balochistan.* The check needs the province to be set on the employee.

## 9. Provident fund
No single statutory rate is assumed: enter your fund's employee and employer percentages. Applied to Basic Salary. Starts at 0.

## 10. Loans and advances
Loan instalment = the smaller of the instalment and the balance, from the start date. An advance is recovered in the payroll whose period contains its payroll date. A negative net pay raises a warning and is not carried forward.

## Not calculated by the system
- **Overtime:** add it as an earning (hours x rate). The law generally requires twice the ordinary rate.
- **Gratuity, leave encashment, final settlement.**
- **Bonuses:** a one-off amount is treated like a normal month when projecting tax for the rest of the year, which over-deducts at first. Use *tax on monthly pay only* or review the line.
- **Tax credits and reliefs** (donations, pension funds, teachers' and researchers' rebates).
- **Tax on benefits**, such as interest-free loans.
- **Leave entitlements** (annual, casual, sick): record only the unpaid days.

## Sources
- Tax: [pakistantaxes.com](https://pakistantaxes.com/fbr-tax-slabs-2026/), [taxhouse.pk](https://taxhouse.pk/salary-tax-slabs/2026-27), [qaaf.com.pk](https://qaaf.com.pk/income-tax-slabs/), [fairtaxint.com](https://fairtaxint.com/pk/tools/salary-tax-calculator)
- EOBI: [streamhcm.com](https://www.streamhcm.com/guides/eobi-contribution-guide)
- Social security and minimum wage: [usemultiplier.com](https://www.usemultiplier.com/pakistan/payroll), [shahzebspeaks.com](https://www.shahzebspeaks.com/minimum-wage-calculator-pakistan/)
- [Payment of Wages Act 1936 (Punjab text)](https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Payment%20of%20Wages%20Act%201936.pdf)

## Removing and approving
Remove Calculated Deductions deletes every calculated line, restores prorated earnings to their full amounts and returns the payroll to Not Calculated. A payroll with a negative net salary or a deduction that could not be worked out cannot be approved.
