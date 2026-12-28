import {
  BadgeCheck, Banknote, BookOpen, Briefcase, Building2, CalendarOff, HandCoins, LayoutDashboard, PenLine,
  Percent, Receipt, ScrollText, ShieldPlus, SlidersHorizontal, Users, Wallet,
} from "lucide-react";

export type Item = [path: string, label: string, icon: typeof Users];

export const NAV: [string, Item[]][] = [
  ["Overview", [["", "Dashboard", LayoutDashboard]]],
  ["Transactions", [["/payrolls", "Payrolls", Banknote], ["/advances", "Advances", HandCoins],
    ["/loans", "Loans", Wallet], ["/leaves", "Unpaid leaves & lates", CalendarOff]]],
  ["People", [["/employees", "Employees", Users]]],
  ["Masters", [["/components", "Salary components", SlidersHorizontal], ["/accounts", "Chart of accounts", BookOpen],
    ["/departments", "Departments", Building2], ["/designations", "Designations", Briefcase],
    ["/rates", "Tax & statutory rates", Percent], ["/social-security", "Social security", ShieldPlus]]],
  ["Administration", [["/printing", "Payslip design", Receipt], ["/signatures", "E-signatures", PenLine],
    ["/business", "Business information", BadgeCheck], ["/logs", "Audit logs", ScrollText]]],
];
