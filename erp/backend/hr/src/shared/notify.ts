import { prisma, type Tx } from "../../../src/database/prisma";
import { sendMail } from "../../../src/shared/mailer";
import type { Permission } from "./permissions";
import { accountKey, DAILY_EMAIL_LIMIT, DAILY_EMAILS_PER_PAIR, pairKey, takeAllowance } from "./quota";
import { getSettings, type Settings } from "./settings";

export type Template = keyof Settings["notifications"];

/** An email still to be sent, for a notification saved in the same transaction. */
export interface Outgoing { userId: string; subject: string; text: string; from?: string }

/** Who hears about something. Only people with access to the company ever do. */
export type Recipients =
  | { employeeIds: string[] }
  | { userIds: string[] }
  /** The owner and HR staff whose role holds this permission. */
  | { hrWith: Permission }
  /** The employee's leave approvers, or the one approver chosen; HR when none of them can sign in. */
  | { approversOf: string; otherwise: Permission }
  | { approverId: string; otherwise: Permission };

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

// Anyone may open a company and write these texts. So an email carries no links, says who
// caused it, goes only to someone who accepted access, and each account sends a limited number a day.
const LINK = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:\/\S*)?/giu;
export const withoutLinks = (text: string) => text.replace(LINK, "[link removed]");

async function usersFor(tx: Tx, companyId: string, to: Recipients): Promise<string[]> {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { ownerId: true } });
  const members = await tx.hrMember.findMany({ where: { companyId }, include: { role: { select: { permissions: true } } } });
  const staff = (permission: Permission) =>
    [company.ownerId, ...members.filter((m) => m.dashboard === "HR" && m.role.permissions.includes(permission)).map((m) => m.userId)];
  // A login that no longer has any dashboard here, or whose employment has ended, is told nothing more.
  const gone = new Set((await tx.hrEmployee.findMany({
    where: { companyId, userId: { not: null }, employee: { status: { not: "ACTIVE" } } }, select: { userId: true },
  })).map((e) => e.userId));
  const current = new Set([company.ownerId, ...members.map((m) => m.userId).filter((id) => !gone.has(id))]);
  const loginsOf = async (employeeIds: string[]) => (await tx.hrEmployee.findMany({
    where: { companyId, employeeId: { in: employeeIds }, userId: { not: null } }, select: { userId: true },
  })).map((e) => e.userId!).filter((id) => current.has(id));

  if ("hrWith" in to) return staff(to.hrWith).filter((id) => current.has(id));
  if ("userIds" in to) return to.userIds.filter((id) => current.has(id));
  if ("employeeIds" in to) return loginsOf(to.employeeIds);
  const approverIds = "approverId" in to ? [to.approverId]
    : (await tx.hrApprover.findMany({ where: { companyId, employeeId: to.approversOf, kind: "LEAVE" }, select: { approverId: true } })).map((a) => a.approverId);
  const logins = await loginsOf(approverIds);
  return logins.length ? logins : staff(to.otherwise).filter((id) => current.has(id));
}

/**
 * Saves the in-app notification inside the caller's transaction, so it exists exactly when the change
 * does, and returns the emails to send once that has committed. `key` names the event: the same
 * person is never told of the same key twice.
 */
export async function notify(tx: Tx, companyId: string, event: {
  to: Recipients; template: Template; key: string; values: Record<string, string>;
  /** Who caused it, who needs no telling. */
  actorId?: string;
}): Promise<Outgoing[]> {
  const ids = [...new Set(await usersFor(tx, companyId, event.to))].filter((id) => id !== event.actorId);
  if (!ids.length) return [];
  const { notifications } = await getSettings(tx, companyId);
  const note = notifications[event.template];
  const title = fill(note.subject, event.values);
  const body = fill(note.text, event.values);
  const created = await tx.hrNotification.createManyAndReturn({
    data: ids.map((userId) => ({ companyId, userId, kind: event.template, title, body, dedupeKey: event.key })),
    skipDuplicates: true, select: { userId: true },
  });
  return note.enabled ? created.map(({ userId }) => ({ userId, subject: title, text: body, from: event.actorId })) : [];
}

/** In the app only: the owner hears when someone else changes who can see or do what. */
export async function tellOwner(tx: Tx, companyId: string, actorId: string, key: string, title: string, body: string) {
  const { ownerId } = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { ownerId: true } });
  if (actorId === ownerId) return;
  await tx.hrNotification.createMany({ data: [{ companyId, userId: ownerId, kind: "access", title, body, dedupeKey: key }], skipDuplicates: true });
}

/** Sent after the change has been saved, so a mail failure never undoes it. */
export async function deliver(companyId: string, list: Outgoing[]) {
  if (!list.length) return;
  try {
    const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, ownerId: true } });
    const users = await prisma.user.findMany({
      where: { id: { in: list.map((m) => m.userId) }, emailVerifiedAt: { not: null } }, select: { id: true, email: true },
    });
    const address = new Map(users.map((u) => [u.id, u.email]));
    const footer = `\n\nSent automatically by the ERP for ${withoutLinks(company.name)}.`;
    for (const { userId, subject, text, from } of list) {
      const to = address.get(userId);
      if (!to) continue;
      if (from && !(await takeAllowance(pairKey(from, userId), DAILY_EMAILS_PER_PAIR))) continue;
      if (!(await takeAllowance(accountKey(company.ownerId), DAILY_EMAIL_LIMIT))) {
        return void console.warn("Daily notification limit reached; the remaining emails were not sent.");
      }
      // One failed address must not keep the others from hearing.
      await sendMail({ to, subject: withoutLinks(subject), text: withoutLinks(text) + footer })
        .catch((err: Error) => console.error("Notification not sent:", err.message));
    }
  } catch (err) {
    console.error("Notification not sent:", (err as Error).message);
  }
}
