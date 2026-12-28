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
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    code?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFieldErrors({ email: "Email terdaftar wajib diisi." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFieldErrors({ email: "Format email tidak valid." });
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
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
    const nextErrors: { code?: string; newPassword?: string; confirmPassword?: string } = {};
    if (!/^\d{6}$/.test(code.trim())) {
      nextErrors.code = "Kode OTP harus terdiri dari 6 digit angka.";
    }
    if (newPassword.length < 8) {
      nextErrors.newPassword = "Password minimal 8 karakter.";
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Konfirmasi password wajib diisi.";
    } else if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = "Konfirmasi password tidak sama.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), code: code.trim(), newPassword, confirmPassword }),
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

  const inputClass = (hasError?: boolean) =>
    `min-h-[54px] w-full border-2 rounded-md bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white placeholder:text-[#475569] placeholder:font-medium dark:placeholder:text-[#94A3B8] shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 transition-all ${
      hasError ? "border-[#DC2626]" : "border-[#00142F] dark:border-slate-500"
    }`;

  return (
    <AuthFrame>
      <div className="relative flex flex-col items-center md:mt-20 md:pl-[196px] lg:pl-[232px]">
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
          {/* 4 Specialist Agents spread evenly across TOP of the tablet with English pixel name bubbles (Desktop) */}
          <div
            className="pointer-events-none hidden md:flex items-end justify-between inset-x-8 absolute -top-[86px] z-20"
            aria-hidden="true"
          >
            {[
              { src: "/images/mascots/analyst.png", name: "Stock Analyst", delay: "0s" },
              { src: "/images/mascots/map.png", name: "Price Scout", delay: "0.18s" },
              { src: "/images/mascots/intake.png", name: "Intake Bot", delay: "0.36s" },
              { src: "/images/mascots/promo.png", name: "Promo Guard", delay: "0.54s" },
            ].map((ag) => (
              <div key={ag.name} className="flex flex-col items-center">
                <div className="relative mb-2 px-2.5 py-0.5 bg-white dark:bg-[#0D1629] border-2 border-[#FDCC22] rounded-sm shadow-[2px_2px_0_#FDCC22] font-mono text-[10px] font-extrabold text-[#00142F] dark:text-[#FDCC22] whitespace-nowrap">
                  {ag.name}
                  <span className="absolute left-1/2 -bottom-[6px] -translate-x-1/2 w-2.5 h-2.5 bg-white dark:bg-[#0D1629] border-r-2 border-b-2 border-[#FDCC22] rotate-45" />
                </div>
                <Image
                  src={ag.src}
                  alt=""
                  width={64}
                  height={64}
                  className="animate-pixel-step-bob w-14 h-14 object-contain [image-rendering:pixelated] [filter:drop-shadow(1.5px_0_0_#FDCC22)_drop-shadow(-1.5px_0_0_#FDCC22)_drop-shadow(0_1.5px_0_#FDCC22)_drop-shadow(0_-1.5px_0_#FDCC22)]"
                  style={{ animationDelay: ag.delay }}
                />
              </div>
            ))}
          </div>

          {/* Laptop POV: Giant no-bg Warvis peeking from the LEFT edge, outside card bounds */}
          <div
            className="pointer-events-none hidden md:flex flex-col items-start absolute -left-[192px] lg:-left-[228px] bottom-5 z-20"
            aria-hidden="true"
          >
            <div className="mb-1 ml-2 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
              <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
                <span>{bubbleText}</span>
                <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
              </p>
            </div>
            <Image
              src="/images/mascots/peek.webp"
              alt=""
              width={220}
              height={220}
              className="animate-pixel-step-bob w-[184px] h-[184px] lg:w-[216px] lg:h-[216px] object-contain [image-rendering:pixelated]"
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
            <div className="flex flex-col items-center justify-center gap-2 pb-3 border-b-2 border-dashed border-[#00142F]/15 dark:border-slate-600 text-center">
              <img
                src="/images/warvis-logo.svg"
                alt="WARVIS"
                className="h-11 sm:h-12 w-auto object-contain [image-rendering:pixelated]"
              />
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
              <form onSubmit={handleSendOtp} noValidate className="flex flex-col gap-4">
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
                    value={email}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "forgot-email-error" : undefined}
                    onFocus={() => setFocusField("email")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    placeholder="pemilik@warung.id"
                    className={inputClass(Boolean(fieldErrors.email))}
                  />
                  {fieldErrors.email && (
                    <p id="forgot-email-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                      {fieldErrors.email}
                    </p>
                  )}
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
              <form onSubmit={handleResetPassword} noValidate className="flex flex-col gap-4">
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
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    aria-invalid={Boolean(fieldErrors.code)}
                    aria-describedby={fieldErrors.code ? "reset-otp-error" : undefined}
                    onFocus={() => setFocusField("otp")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => {
                      setCode(e.target.value.replace(/\D/g, ""));
                      if (fieldErrors.code) setFieldErrors((prev) => ({ ...prev, code: undefined }));
                    }}
                    placeholder="123456"
                    className={`min-h-[54px] w-full border-2 rounded-md bg-white dark:bg-[#0B1120] px-4 font-mono text-[20px] font-extrabold tracking-[0.25em] text-[#00142F] dark:text-white placeholder:text-[#475569] dark:placeholder:text-[#94A3B8] shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 transition-all ${
                      fieldErrors.code ? "border-[#DC2626]" : "border-[#00142F] dark:border-slate-500"
                    }`}
                  />
                  {fieldErrors.code && (
                    <p id="reset-otp-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                      {fieldErrors.code}
                    </p>
                  )}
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
                      value={newPassword}
                      aria-invalid={Boolean(fieldErrors.newPassword)}
                      aria-describedby={fieldErrors.newPassword ? "reset-new-pw-error" : undefined}
                      onFocus={() => setFocusField("pw")}
                      onBlur={() => setFocusField("idle")}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                      }}
                      placeholder="Minimal 8 karakter"
                      className={`min-h-[54px] min-w-0 flex-1 border-2 rounded-l-md bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white placeholder:text-[#475569] placeholder:font-medium dark:placeholder:text-[#94A3B8] outline-none focus:bg-[#FEF9C3]/35 ${
                        fieldErrors.newPassword ? "border-[#DC2626]" : "border-[#00142F] dark:border-slate-500"
                      }`}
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
                  {fieldErrors.newPassword && (
                    <p id="reset-new-pw-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                      {fieldErrors.newPassword}
                    </p>
                  )}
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
                    value={confirmPassword}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={fieldErrors.confirmPassword ? "reset-confirm-pw-error" : undefined}
                    onFocus={() => setFocusField("pw")}
                    onBlur={() => setFocusField("idle")}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (fieldErrors.confirmPassword) setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }}
                    placeholder="Ulangi password baru"
                    className={inputClass(Boolean(fieldErrors.confirmPassword))}
                  />
                  {fieldErrors.confirmPassword && (
                    <p id="reset-confirm-pw-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                      {fieldErrors.confirmPassword}
                    </p>
                  )}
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
