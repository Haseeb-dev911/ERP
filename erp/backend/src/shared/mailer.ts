import nodemailer from "nodemailer";
import { env, isProd } from "../config/env";
import { AppError } from "./errors";

export interface Mail { to: string; subject: string; text: string; html?: string }

/** Tests read sent mail from here; nothing leaves the machine under NODE_ENV=test. */
export const outbox: Mail[] = [];

const transport = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

export async function sendMail(mail: Mail) {
  if (env.NODE_ENV === "test") return void outbox.push(mail);
  try {
    if (!transport) throw new Error("SMTP_HOST is not set.");
    await transport.sendMail({ from: env.EMAIL_FROM || env.SMTP_USER, ...mail });
  } catch (err) {
    console.error("Email could not be sent:", (err as Error).message);
    if (isProd) throw new AppError("The email could not be sent. Try again later.", 502, "EMAIL_FAILED");
    // Development only: show the message so a link can still be used.
    console.log(`--- email to ${mail.to}: ${mail.subject}\n${mail.text}`);
  }
}
