import nodemailer from "nodemailer";

export interface SendWarvisEmailParams {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendWarvisEmailResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function getGmailCredentials() {
  const user = process.env.GMAIL_USER?.trim() || "";
  const rawPass = process.env.GMAIL_APP_PASSWORD?.trim() || "";
  const pass = rawPass.replace(/\s+/g, "");
  return { user, pass };
}

export function isGmailConfigured(): boolean {
  const { user, pass } = getGmailCredentials();
  return Boolean(user && pass);
}

function createGmailTransporter() {
  const { user, pass } = getGmailCredentials();
  if (!user || !pass) {
    throw new Error(
      "Konfigurasi email belum lengkap. Tambahkan GMAIL_USER dan GMAIL_APP_PASSWORD pada file environment (.env / .env.local / Vercel)."
    );
  }

  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user,
      pass,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

export async function sendWarvisEmail({
  to,
  subject,
  html,
  text,
}: SendWarvisEmailParams): Promise<SendWarvisEmailResult> {
  const recipient = to.trim();
  if (!isValidEmail(recipient)) {
    throw new Error("Alamat email tujuan tidak valid.");
  }

  const trimmedSubject = subject.trim();
  if (!trimmedSubject) {
    throw new Error("Subjek email tidak boleh kosong.");
  }

  const { user } = getGmailCredentials();
  const transporter = createGmailTransporter();

  const info = await transporter.sendMail({
    from: `"WARVIS Notifikasi" <${user}>`,
    to: recipient,
    subject: trimmedSubject,
    html,
    ...(text ? { text } : {}),
  });

  return {
    messageId: info.messageId,
    accepted: (info.accepted || []).map(String),
    rejected: (info.rejected || []).map(String),
  };
}
