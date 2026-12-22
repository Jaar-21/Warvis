import { AuthFrame } from "@/components/auth/AuthFrame";
import { RegisterForm } from "@/components/auth/RegisterForm";

export default function RegisterPage() {
  return (
    <AuthFrame title="Buat akun pemilik" description="Daftarkan toko dan mulai gunakan Warvis.">
      <RegisterForm />
    </AuthFrame>
  );
}
