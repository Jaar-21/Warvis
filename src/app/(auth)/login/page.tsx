import { AuthFrame } from "@/components/auth/AuthFrame";
import { LoginForm } from "@/components/auth/LoginForm";

export default function LoginPage() {
  return (
    <AuthFrame title="Masuk ke Warvis" description="Kelola operasional toko dengan aman.">
      <LoginForm />
    </AuthFrame>
  );
}
