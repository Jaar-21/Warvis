"use client";

import React, { useState } from "react";
import Image from "next/image";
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
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [focusField, setFocusField] = useState<"idle" | "email" | "otp" | "pw">("idle");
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

  const bubbleText = loading
    ? "Diproses..."
    : focusField === "pw"
    ? "Sandi baru!"
    : focusField === "otp"
    ? "Cek email!"
    : focusField === "email"
    ? "Tulis email!"
    : step === "email"
    ? "Lupa sandi?"
    : "Masukkan OTP!";

  const inputClass =
    "min-h-[54px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22] transition-all";

  return (
    <AuthFrame>
      <div className="relative flex flex-col items-center md:pl-[106px] lg:pl-[138px]">
        {/* Mobile mascot (no bg) */}
        <div className="mb-3 flex md:hidden items-center justify-center gap-3">
          <Image
            src="/images/mascots/peek.webp"
            alt="Maskot Warvis"
            width={96}
            height={96}
            className="animate-pixel-step-bob w-24 h-24 object-contain [image-rendering:pixelated]"
            priority
          />
          <div className="relative bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-2 shadow-[3px_3px_0_#00142F]">
            <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1">
              <span>{bubbleText}</span>
              <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
            </p>
          </div>
        </div>

        {/* Main Laptop/Tablet-Sized White Pixel Card */}
        <div className="relative z-10 w-full bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[10px_10px_0_#00142F] dark:shadow-[10px_10px_0_#030712]">
          {/* 4 Specialist Agents hanging out & gripping the tablet edges (Desktop) */}
          <div
            className="pointer-events-none hidden md:flex items-end gap-1.5 absolute -top-[58px] right-5 z-20"
            aria-hidden="true"
          >
            <Image
              src="/images/mascots/analyst.png"
              alt=""
              width={64}
              height={64}
              className="animate-pixel-step-bob w-14 h-14 object-contain [image-rendering:pixelated]"
            />
            <Image
              src="/images/mascots/map.png"
              alt=""
              width={64}
              height={64}
              className="animate-pixel-step-bob w-14 h-14 object-contain [image-rendering:pixelated]"
              style={{ animationDelay: "0.2s" }}
            />
          </div>
          <div
            className="pointer-events-none hidden md:flex flex-col items-start gap-2 absolute -right-[74px] bottom-6 z-20"
            aria-hidden="true"
          >
            <Image
              src="/images/mascots/intake.png"
              alt=""
              width={72}
              height={72}
              className="animate-pixel-step-bob w-16 h-16 object-contain [image-rendering:pixelated]"
              style={{ animationDelay: "0.35s" }}
            />
            <Image
              src="/images/mascots/promo.png"
              alt=""
              width={72}
              height={72}
              className="animate-pixel-step-bob w-16 h-16 object-contain [image-rendering:pixelated]"
              style={{ animationDelay: "0.5s" }}
            />
          </div>

          {/* Laptop POV: Giant no-bg Warvis peeking from the LEFT edge */}
          <div
            className="pointer-events-none hidden md:flex flex-col items-start absolute -left-[208px] lg:-left-[236px] bottom-5 z-20"
            aria-hidden="true"
          >
            <div className="mb-1 ml-6 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
              <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
                <span>{bubbleText}</span>
                <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
              </p>
            </div>
            <Image
              src="/images/mascots/peek.webp"
              alt=""
              width={280}
              height={280}
              className="animate-pixel-step-bob w-[240px] h-[240px] lg:w-[272px] lg:h-[272px] object-contain [image-rendering:pixelated]"
              priority
            />
          </div>

          {/* Clean Pixel Window Bar */}
          <div className="bg-[#00142F] px-6 py-3.5 border-b-[3px] border-[#00142F] flex items-center justify-between rounded-t-[3px]">
            <div className="flex items-center gap-2" aria-hidden="true">
              <span className="w-3.5 h-3.5 bg-[#FF6B6B] border border-black inline-block" />
              <span className="w-3.5 h-3.5 bg-[#FDCC22] border border-black inline-block" />
              <span className="w-3.5 h-3.5 bg-[#4ADE80] border border-black inline-block" />
            </div>
            <span className="px-3 py-1 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
              RESET PASSWORD
            </span>
          </div>

          <div className="p-5 sm:p-7 flex flex-col gap-4">
            <div className="flex flex-col items-center justify-center gap-1 pb-2 border-b-2 border-dashed border-[#00142F]/15 dark:border-slate-600 text-center">
              <img
                src="/images/warvis-logo.svg"
                alt="WARVIS"
                className="h-7 sm:h-8 w-auto object-contain [image-rendering:pixelated]"
              />
              <h1 className="font-headline text-[16px] font-extrabold text-[#00142F] dark:text-white">
                Lupa Password Akun Warvis
              </h1>
              <p className="font-body text-[12px] text-[#475569] dark:text-slate-300">
                {step === "email"
                  ? "Masukkan email terdaftar untuk menerima kode OTP 6 digit."
                  : `Masukkan kode OTP yang dikirim ke ${email} dan password baru Anda.`}
              </p>
            </div>

            {info && (
              <p className="border-2 border-[#15803D] bg-[#DCFCE7] p-3.5 rounded-sm font-body text-[13px] font-bold text-[#14532D] shadow-[2px_2px_0_#15803D]">
                {info}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="border-2 border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-body text-[13px] font-bold text-[#991B1B] shadow-[2px_2px_0_#DC2626]"
              >
                {error}
              </p>
            )}

            {step === "email" ? (
              <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
                  >
                    Email Terdaftar
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onFocus={() => setFocusField("email")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="pemilik@warung.id"
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all whitespace-nowrap"
                  >
                    ← Kembali Masuk
                  </Link>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center px-5 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
                  >
                    {loading ? "Mengirim OTP..." : "Kirim Kode OTP →"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="reset-otp"
                    className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
                  >
                    Kode OTP (6 digit)
                  </label>
                  <input
                    id="reset-otp"
                    type="text"
                    required
                    maxLength={6}
                    value={code}
                    onFocus={() => setFocusField("otp")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="min-h-[54px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-4 font-mono text-[20px] font-extrabold tracking-[0.25em] text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22] transition-all"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-new-pw"
                    className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
                  >
                    Password Baru (min. 8 karakter)
                  </label>
                  <div className="flex shadow-[4px_4px_0_#00142F] rounded-md">
                    <input
                      id="reset-new-pw"
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={newPassword}
                      onFocus={() => setFocusField("pw")}
                      onBlur={() => setFocusField("idle")}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className="min-h-[54px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-l-md bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white outline-none focus:bg-[#FEF9C3]/35"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? "Sembunyikan password" : "Lihat password"}
                      className="px-4 border-2 border-l-0 border-[#00142F] dark:border-slate-500 rounded-r-md bg-white dark:bg-[#111C35] font-mono text-[12px] font-bold text-[#00142F] dark:text-white hover:bg-[#FEF9C3] cursor-pointer"
                    >
                      {showNewPassword ? "Tutup" : "Lihat"}
                    </button>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="reset-confirm-pw"
                    className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
                  >
                    Konfirmasi Password Baru
                  </label>
                  <input
                    id="reset-confirm-pw"
                    type={showNewPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onFocus={() => setFocusField("pw")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center px-4 py-2 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[12px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all whitespace-nowrap"
                  >
                    ← Kembali Masuk
                  </Link>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center px-5 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[2px_2px_0_#00142F] hover:brightness-95 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
                  >
                    {loading ? "Menyimpan..." : "Simpan Password →"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </AuthFrame>
  );
}
