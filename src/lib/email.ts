import "server-only";
import nodemailer from "nodemailer";
import { getAllowedEmail, signReminderToken } from "./auth";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendReminderEmail(params: {
  id?: string;
  title: string;
  body: string;
  remindAt?: string | null;
}): Promise<boolean> {
  const toEmail = getAllowedEmail();
  const completeUrl = params.id
    ? `https://memo-mt.vercel.app/api/reminders/${params.id}/complete?token=${signReminderToken(params.id)}`
    : null;
  const formattedTime = params.remindAt
    ? new Intl.DateTimeFormat("it-IT", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone: "Europe/Rome",
      }).format(new Date(params.remindAt))
    : "Adesso";

  const subject = `⏰ PROMEMORIA MEMO·MT: ${params.title}`;
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#F4F1EA; padding:28px 16px; color:#1F2421;">
      <div style="max-width:540px; margin:0 auto; background:#FFFFFF; border:1px solid #E5DFD2; border-radius:20px; overflow:hidden;">
        <div style="background:#E2AD44; padding:16px 24px; color:#1F2421;">
          <div style="font-size:12px; font-weight:700; letter-spacing:1.2px; text-transform:uppercase;">
            ⏰ Promemoria in scadenza · MEMO·MT
          </div>
        </div>
        <div style="padding:24px;">
          <h1 style="margin:0 0 12px; font-size:22px; line-height:1.3; color:#1F2421;">
            ${escapeHtml(params.title)}
          </h1>
          <p style="margin:0 0 18px; font-size:16px; line-height:1.6; color:#3F4540; background:#F4F1EA; padding:14px 16px; border-radius:12px;">
            ${escapeHtml(params.body)}
          </p>
          <p style="margin:0 0 22px; font-size:13px; color:#78716C;">
            📅 Scadenza: <strong>${escapeHtml(formattedTime)}</strong>
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:10px;">
            ${
              completeUrl
                ? `<a href="${completeUrl}" style="display:inline-block; background:#2CA568; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:11px 22px; border-radius:999px; margin-right:8px;">
                    ✓ Segna come Fatto
                  </a>`
                : ""
            }
            <a href="https://memo-mt.vercel.app" style="display:inline-block; background:#F4F1EA; color:#1F2421; border:1px solid #DED8CA; text-decoration:none; font-weight:600; font-size:14px; padding:11px 22px; border-radius:999px;">
              Apri MEMO·MT
            </a>
          </div>
        </div>
      </div>
    </div>
  `;
  const text = `⏰ PROMEMORIA MEMO·MT: ${params.title}\n\n${params.body}\n\nScadenza: ${formattedTime}\nApri: https://memo-mt.vercel.app`;

  // 1. Try Resend if configured
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "MEMO·MT <onboarding@resend.dev>",
          to: [toEmail],
          subject,
          html,
          text,
        }),
      });
      if (res.ok) return true;
      console.warn("Resend email failed:", await res.text());
    } catch (err) {
      console.warn("Resend email error:", err);
    }
  }

  // 2. Try Gmail SMTP with App Password if configured
  const gmailPass = process.env.GMAIL_APP_PASSWORD;
  if (gmailPass) {
    try {
      const gmailUser = process.env.GMAIL_USER || toEmail;
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass.replace(/\s+/g, ""),
        },
      });
      await transporter.sendMail({
        from: `MEMO·MT <${gmailUser}>`,
        to: toEmail,
        subject,
        text,
        html,
      });
      return true;
    } catch (err) {
      console.warn("Gmail SMTP email error:", err);
    }
  }

  return false;
}
