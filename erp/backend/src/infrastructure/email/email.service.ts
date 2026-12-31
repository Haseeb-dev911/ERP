import { env } from "../../config/env";
import { sendMail } from "../../shared/mailer";
import { renderEmail } from "./templates/base-layout";

export interface CodeMail { to: string; name: string; code: string; token: string }
export interface InvitationMail { to: string; url: string; company: string; inviter: string; dashboards: string; expires: string }
export interface AccessMail { to: string; url: string; company: string; dashboards: string }

const link = (path: string, { token, to }: CodeMail) =>
  `${env.FRONTEND_URL}${path}?token=${token}&email=${encodeURIComponent(to)}`;

const send = (mail: CodeMail, subject: string, path: string, content: { heading: string; intro: string; button: string; expires: string }) =>
  sendMail({ to: mail.to, subject, ...renderEmail({ ...content, code: mail.code, url: link(path, mail) }) });

export const emailService = {
  sendVerification: (mail: CodeMail) => send(mail, "Verify your email address", "/verify-email", {
    heading: "Verify your email address", intro: `Hi ${mail.name}, confirm your email address to activate your account.`,
    button: "Verify email address", expires: "24 hours",
  }),
  /** The link is the only way in: it is never a password, and it works once. */
  sendInvitation: ({ to, url, company, inviter, dashboards, expires }: InvitationMail) =>
    sendMail({
      to, subject: `Invitation to join ${company}`,
      ...renderEmail({
        heading: `Join ${company}`, intro: `${inviter} has invited you to ${company} with ${dashboards} access. Open the link to accept and set up your sign-in.`,
        button: "Accept invitation", url, expires, footer: "If you were not expecting this, ignore it. Nothing happens unless you accept.",
      }),
    }),
  sendAccessGranted: ({ to, url, company, dashboards }: AccessMail) =>
    sendMail({
      to, subject: `New access in ${company}`,
      text: [`You now have ${dashboards} access in ${company}.`, `Sign in to open it: ${url}`].join("\n"),
    }),
  sendPasswordReset: (mail: CodeMail) => send(mail, "Reset your password", "/reset-password", {
    heading: "Reset your password", intro: `Hi ${mail.name}, we received a request to reset your password. Once it changes, every session is signed out.`,
    button: "Reset password", expires: "30 minutes",
  }),
};
