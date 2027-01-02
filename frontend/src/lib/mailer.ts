import nodemailer from "nodemailer";

export const ADMIN_EMAIL = (process.env.B2B_ADMIN_EMAIL || "brochu.p@gmail.com").trim();
export const PORTAL_BASE_URL = (
  process.env.PUBLIC_PORTAL_URL || "https://oeuvralis-quebec.cloud.run"
).trim();

export interface EmailPayload {
  to: string;
  cc?: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export interface AdminEmailPayload {
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
}

export interface AdminEmailResult {
  sent: boolean;
  provider?: "smtp" | "resend";
  to: string;
  note?: string;
}

export async function sendCustomEmail(payload: EmailPayload): Promise<AdminEmailResult> {
  // Option 1: Gmail / SMTP App Password (preferred — SMTP_USER + SMTP_PASS)
  const smtpUser = (process.env.SMTP_USER || ADMIN_EMAIL).trim();
  const smtpPass = (process.env.SMTP_PASS || "").replace(/\s+/g, "").trim();
  if (smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || 465);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `"Oeuvralis" <${smtpUser}>`,
      to: payload.to,
      cc: payload.cc || undefined,
      replyTo: payload.replyTo || undefined,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return { sent: true, provider: "smtp", to: payload.to };
  }

  // Option 2: Resend API fallback (if RESEND_API_KEY is configured)
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    const fromAddr = process.env.EMAIL_FROM || "Oeuvralis <onboarding@resend.dev>";
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [payload.to],
        cc: payload.cc ? [payload.cc] : undefined,
        reply_to: payload.replyTo || undefined,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });
    if (r.ok) {
      return { sent: true, provider: "resend", to: payload.to };
    }
  }

  return {
    sent: false,
    to: payload.to,
    note: "Configurez SMTP_PASS (mot de passe d'application Gmail) dans Secret Manager pour l'envoi courriel automatique, ou utilisez le bouton mailto.",
  };
}

export async function sendAdminEmail(payload: AdminEmailPayload): Promise<AdminEmailResult> {
  return sendCustomEmail({
    to: ADMIN_EMAIL,
    replyTo: payload.replyTo,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });
}
