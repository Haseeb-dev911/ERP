"use client";
import { useParams } from "next/navigation";
import { useGet } from "@/lib/query";
import { DraftedEmployee } from "../employee/employee-form";
import { useCompany, useList, type Account, type Component, type Employee, type Master } from "../lib";

export function EmployeeEditor() {
  const { api } = useCompany();
  const { employeeId } = useParams<{ employeeId: string }>();
  const isNew = employeeId === "new";
  const employee = useGet<Employee>(`${api}/employees/${employeeId}`, !isNew, { fresh: true });
  const departments = useList<Master>("departments");
  const designations = useList<Master>("designations");
  const accounts = useList<Account>("accounts");
  const components = useList<Component>("components");

  const error = [employee, departments, designations, accounts, components].find((q) => q.error && !q.data)?.error;
  if (error) return <p className="error">{error.message}</p>;
  // The form copies the record once, so wait for a current copy of it.
  if ((!isNew && !(employee.data && employee.isFetchedAfterMount)) || !departments.data || !designations.data || !accounts.data || !components.data) {
    return <div className="skeleton h-96 max-w-3xl" aria-label="Loading" />;
  }
  return (
    <DraftedEmployee key={employeeId} employee={isNew ? undefined : employee.data} departments={departments.data} designations={designations.data}
      accounts={accounts.data} components={components.data} />
  );
}
