import { env } from "../../config/env";
import { sendMail } from "../../shared/mailer";
import { renderEmail } from "./templates/base-layout";

export interface CodeMail { to: string; name: string; code: string; token: string }

const link = (path: string, { token, to }: CodeMail) =>
  `${env.FRONTEND_URL}${path}?token=${token}&email=${encodeURIComponent(to)}`;

const send = (mail: CodeMail, subject: string, path: string, content: { heading: string; intro: string; button: string; expires: string }) =>
  sendMail({ to: mail.to, subject, ...renderEmail({ ...content, code: mail.code, url: link(path, mail) }) });

export const emailService = {
  sendVerification: (mail: CodeMail) => send(mail, "Verify your email address", "/verify-email", {
    heading: "Verify your email address", intro: `Hi ${mail.name}, confirm your email address to activate your account.`,
    button: "Verify email address", expires: "24 hours",
  }),
  sendPasswordReset: (mail: CodeMail) => send(mail, "Reset your password", "/reset-password", {
    heading: "Reset your password", intro: `Hi ${mail.name}, we received a request to reset your password. Once it changes, every session is signed out.`,
    button: "Reset password", expires: "30 minutes",
  }),
};
