"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";

export default function LupaPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Gagal mengirim kode OTP.");
      setInfo(json?.message || "Kode OTP terkirim ke email Anda.");
      setStep("reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, newPassword, confirmPassword }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Gagal mengubah password.");
      setInfo(json?.message || "Password berhasil diubah.");
      window.setTimeout(() => {
        router.push("/login");
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan jaringan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthFrame>
      <div className="mx-auto max-w-md bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[10px_10px_0_#00142F] overflow-hidden">
        <div className="bg-[#00142F] px-5 py-3 border-b-[3px] border-[#00142F] flex items-center justify-between">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3 h-3 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-3 py-1 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            RESET PASSWORD
          </span>
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div className="text-center border-b-2 border-dashed border-[#00142F]/15 pb-3">
            <h1 className="font-headline text-[18px] font-extrabold text-[#00142F] dark:text-white">
              Lupa Password Akun
            </h1>
            <p className="font-body text-[12px] text-[#475569] dark:text-slate-300 mt-1">
              {step === "email"
                ? "Masukkan email terdaftar untuk menerima kode OTP 6 digit."
                : `Masukkan kode OTP yang dikirim ke ${email} dan password baru Anda.`}
            </p>
          </div>

          {info && (
            <p className="border-2 border-[#15803D] bg-[#DCFCE7] p-3 rounded-sm font-body text-[12px] font-bold text-[#14532D]">
              {info}
            </p>
          )}

          {error && (
            <p role="alert" className="border-2 border-[#DC2626] bg-[#FEE2E2] p-3 rounded-sm font-body text-[12px] font-bold text-[#991B1B]">
              {error}
            </p>
          )}

          {step === "email" ? (
            <form onSubmit={handleSendOtp} className="flex flex-col gap-3">
              <div>
                <label htmlFor="forgot-email" className="block font-headline text-[13px] font-bold mb-1">
                  Email Terdaftar
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pemilik@warung.id"
                  className="min-h-[46px] w-full border-2 border-[#00142F] rounded-md px-3.5 font-body text-[14px] font-bold bg-white dark:bg-[#0B1120]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[46px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] font-headline text-[14px] font-extrabold text-[#00142F] shadow-[3px_3px_0_#00142F] disabled:opacity-60"
              >
                {loading ? "Mengirim OTP..." : "Kirim Kode OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="flex flex-col gap-3">
              <div>
                <label htmlFor="reset-otp" className="block font-headline text-[13px] font-bold mb-1">
                  Kode OTP (6 digit)
                </label>
                <input
                  id="reset-otp"
                  type="text"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="min-h-[46px] w-full border-2 border-[#00142F] rounded-md px-3.5 font-mono text-[16px] font-bold tracking-widest bg-white dark:bg-[#0B1120]"
                />
              </div>
              <div>
                <label htmlFor="reset-new-pw" className="block font-headline text-[13px] font-bold mb-1">
                  Password Baru (min. 8 karakter)
                </label>
                <input
                  id="reset-new-pw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[46px] w-full border-2 border-[#00142F] rounded-md px-3.5 font-body text-[14px] font-bold bg-white dark:bg-[#0B1120]"
                />
              </div>
              <div>
                <label htmlFor="reset-confirm-pw" className="block font-headline text-[13px] font-bold mb-1">
                  Konfirmasi Password Baru
                </label>
                <input
                  id="reset-confirm-pw"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[46px] w-full border-2 border-[#00142F] rounded-md px-3.5 font-body text-[14px] font-bold bg-white dark:bg-[#0B1120]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[46px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] font-headline text-[14px] font-extrabold text-[#00142F] shadow-[3px_3px_0_#00142F] disabled:opacity-60"
              >
                {loading ? "Menyimpan..." : "Simpan Password Baru"}
              </button>
            </form>
          )}

          <div className="text-center pt-1">
            <Link
              href="/login"
              className="font-label text-[12px] font-bold text-[#00142F] dark:text-[#FDCC22] underline"
            >
              Kembali ke halaman Masuk
            </Link>
          </div>
        </div>
      </div>
    </AuthFrame>
  );
}
