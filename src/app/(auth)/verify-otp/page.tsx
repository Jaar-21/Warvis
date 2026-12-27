import { AuthFrame } from "@/components/auth/AuthFrame";
import { VerifyOtpForm } from "@/components/auth/VerifyOtpForm";

export default async function VerifyOtpPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawEmail = Array.isArray(params.email) ? params.email[0] : params.email;
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  return (
    <AuthFrame>
      <VerifyOtpForm initialEmail={email} />
    </AuthFrame>
  );
}
