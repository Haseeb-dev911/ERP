import { prisma } from "../../../src/database/prisma";
import { sendMail } from "../../../src/shared/mailer";
import type { Notification } from "./settings";

export interface Message { to: string; subject: string; text: string }

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

/** The emails a notification produces; none while it is switched off. */
export const messages = (note: Notification, to: (string | null | undefined)[], values: Record<string, string>): Message[] =>
  note.enabled ? to.filter((address): address is string => !!address).map((address) => ({ to: address, subject: fill(note.subject, values), text: fill(note.text, values) })) : [];

// Anyone may open a company, write these texts and type the addresses they go to. So an email
// carries no links, says who caused it, and each account sends a limited number a day.
const LINK = /(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+|(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:\/\S*)?/giu;
export const withoutLinks = (text: string) => text.replace(LINK, "[link removed]");

export const DAILY_EMAIL_LIMIT = 200;
const sent = new Map<string, { day: string; count: number }>();

/** Takes one from the account's allowance for the day; false once it is used up. Kept per server process. */
export function takeAllowance(account: string, day = new Date().toISOString().slice(0, 10)) {
  const used = sent.get(account);
  const count = used?.day === day ? used.count : 0;
  if (count >= DAILY_EMAIL_LIMIT) return false;
  sent.set(account, { day, count: count + 1 });
  return true;
}

/** Sent after the change has been saved, so a mail failure never undoes it. */
export async function deliver(companyId: string, list: Message[]) {
  if (!list.length) return;
  try {
    const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true, ownerId: true } });
    const footer = `\n\nSent automatically by the ERP for ${withoutLinks(company.name)}.`;
    for (const { to, subject, text } of list) {
      if (!takeAllowance(company.ownerId)) return void console.warn("Daily notification limit reached; the remaining emails were not sent.");
      await sendMail({ to, subject: withoutLinks(subject), text: withoutLinks(text) + footer });
    }
  } catch (err) {
    console.error("Notification not sent:", (err as Error).message);
  }
}
