export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface EmailContent {
  heading: string;
  intro: string;
  /** Left out for emails whose button is the only way in, such as an invitation. */
  code?: string;
  button: string;
  url: string;
  expires: string;
  footer?: string;
}

/** One layout for every account email: an optional 6-digit code, and a button. */
export function renderEmail({ heading, intro, code, button, url, expires, footer = "If you did not request this email, you can safely ignore it." }: EmailContent) {
  const [safeUrl, safeIntro] = [escapeHtml(url), escapeHtml(intro)];
  const expiry = code ? `The code and the link expire in ${expires}.` : `The link expires in ${expires}.`;
  const codeBox = code
    ? `<div style="margin:24px 0;padding:18px;background:#F7F6FF;border:1px dashed #C9C3F8;border-radius:12px;text-align:center;">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6E6E8A;">Your code</div>
<div style="font-size:32px;font-weight:700;letter-spacing:.28em;color:#5B4BE8;font-family:Consolas,Menlo,monospace;">${escapeHtml(code)}</div></div>`
    : `<div style="height:24px;"></div>`;
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:32px 16px;background:#F4F4F8;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#14142B;">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(code ? `Your code is ${code}` : heading)}</div>
<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E6E6EF;border-radius:16px;padding:32px;">
<p style="margin:0 0 20px;font-weight:700;color:#5B4BE8;">ERP Payroll</p>
<h1 style="margin:0 0 12px;font-size:22px;">${escapeHtml(heading)}</h1>
<p style="margin:0;font-size:15px;line-height:1.6;color:#4A4A68;">${safeIntro}</p>
${codeBox}
<a href="${safeUrl}" style="display:inline-block;padding:13px 26px;background:#5B4BE8;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">${escapeHtml(button)}</a>
<p style="margin:20px 0 0;font-size:13px;color:#6E6E8A;">${escapeHtml(expiry)}</p>
<p style="margin:8px 0 0;font-size:12px;color:#9A9AB0;word-break:break-all;">${safeUrl}</p>
<p style="margin:24px 0 0;font-size:12px;color:#9A9AB0;">${escapeHtml(footer)}</p>
</div></body></html>`;
  const text = [intro, "", ...(code ? [`Your code: ${code}`] : []), `${button}: ${url}`, "", expiry, footer].join("\n");
  return { html, text };
}
