import type { Confirmation } from "@/components/confirm";

/** The same question wherever a payroll can be deleted. */
export const deletePayroll = (run: () => Promise<boolean>): Confirmation => ({
  title: "Delete Payroll?",
  message: "Are you sure you want to delete this payroll? This action cannot be undone.",
  label: "Delete Payroll",
  run,
});
