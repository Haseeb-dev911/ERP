import { prisma, withTenant } from "../../../../src/database/prisma";
import { fullName } from "../../shared/employee";
import { deliver, notify, type Outgoing } from "../../shared/notify";
import type { Permission } from "../../shared/permissions";
import { getSettings } from "../../shared/settings";
import { addDays, iso, localParts, utcDate } from "../../shared/time";
import { KINDS } from "../records/records.kinds";

/** How far back a reminder is still sent, so a server that was down catches up without flooding. */
const CATCH_UP_DAYS = 30;

/**
 * Tells HR about the reminders that have fallen due, on records and company documents. Safe to run
 * any number of times: each reminder is told once per person for each date it is set to.
 */
export async function runReminders(now = new Date()) {
  let told = 0;
  const companies = await prisma.company.findMany({ where: { module: "HR" }, select: { id: true, ownerId: true } });
  for (const { id: companyId, ownerId } of companies) {
    try {
      const outgoing = await withTenant(companyId, async (tx) => {
        const day = localParts(now, (await getSettings(tx, companyId)).timeZone).date;
        const from = addDays(day, -CATCH_UP_DAYS);
        const list: Outgoing[] = [];
        const records = await tx.hrRecord.findMany({
          where: { companyId, data: { path: ["setReminder"], equals: true } },
          include: { employee: { select: { firstName: true, lastName: true } } },
        });
        for (const record of records) {
          const data = record.data as { reminderDate?: string; reminderMessage?: string; notifyHr?: boolean };
          const def = KINDS[record.kind as keyof typeof KINDS];
          if (!def || !data.reminderDate || data.reminderDate > day || data.reminderDate < from) continue;
          // Only those who may open the tab hear about it; without "notify all", only the owner.
          const permission = `${def.access === "policy" ? "profile" : def.access}.view` as Permission;
          list.push(...await notify(tx, companyId, {
            to: data.notifyHr ? { hrWith: permission } : { userIds: [ownerId] },
            template: "documentReminder", key: `reminder:${record.id}:${data.reminderDate}`,
            values: { title: `${def.label} of ${fullName(record.employee)}`, message: data.reminderMessage ?? "A reminder is due.", reminder_date: data.reminderDate },
          }));
        }
        const documents = await tx.hrDocument.findMany({ where: { companyId, reminderDate: { gte: utcDate(from), lte: utcDate(day) } } });
        for (const document of documents) {
          const date = iso(document.reminderDate!);
          list.push(...await notify(tx, companyId, {
            to: { hrWith: "documents.manage" }, template: "documentReminder", key: `reminder:${document.id}:${date}`,
            values: { title: document.title, message: document.reminderMessage ?? "A reminder is due.", reminder_date: date },
          }));
        }
        return list;
      });
      told += outgoing.length;
      await deliver(companyId, outgoing);
    } catch (err) {
      console.error(`Reminders for company ${companyId} failed:`, (err as Error).message);
    }
  }
  return told;
}

/** Hourly, and once shortly after start. Only the running server schedules it. */
export function startReminders() {
  const run = () => void runReminders().catch((err: Error) => console.error("Reminders failed:", err.message));
  setTimeout(run, 30_000).unref();
  setInterval(run, 60 * 60_000).unref();
}
