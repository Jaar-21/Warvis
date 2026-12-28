"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyOtpForm({ initialEmail = "" }: { initialEmail?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(initialEmail ? RESEND_COOLDOWN_SECONDS : 0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    initialEmail ? "Kode OTP 6 digit telah dikirim ke email Anda. Berlaku selama 10 menit." : ""
  );
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const code = digits.join("");

  function updateDigit(index: number, rawValue: string) {
    setError("");
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    // Handle multi-digit input (e.g. mobile SMS/email autofill or paste)
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < cleaned.length && index + i < OTP_LENGTH; i++) {
        next[index + i] = cleaned[i];
      }
      setDigits(next);
      const focusIdx = Math.min(index + cleaned.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = "";
        return next;
      });
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    setError("");
    const next = Array(OTP_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setDigits(next);
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  }

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || verified) return;
    setError("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Masukkan alamat email yang digunakan saat mendaftar.");
      return;
    }
    if (code.length !== OTP_LENGTH) {
      setError("Masukkan lengkap 6 digit kode OTP.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, code }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (result.alreadyVerified) {
          setNotice("Akun sudah terverifikasi! Mengarahkan ke halaman masuk...");
          router.replace("/login");
          return;
        }
        throw new Error(result.error || "Verifikasi OTP gagal.");
      }
      setVerified(true);
      setNotice("Verifikasi berhasil! Mengarahkan ke Dashboard...");
      router.replace(result.redirectTo || "/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Verifikasi OTP gagal. Coba lagi.");
      setLoading(false);
    }
  }

  async function handleResend() {
    setError("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Masukkan alamat email terlebih dahulu.");
      return;
    }
    if (cooldown > 0 || resending) return;

    setResending(true);
    try {
      const response = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (typeof result.retryAfterSeconds === "number" && result.retryAfterSeconds > 0) {
          setCooldown(result.retryAfterSeconds);
        }
        throw new Error(result.error || "Gagal mengirim ulang kode OTP.");
      }
      setDigits(Array(OTP_LENGTH).fill(""));
      setCooldown(result.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
      setNotice("Kode OTP baru telah dikirim ke email Anda. Berlaku selama 10 menit.");
      inputRefs.current[0]?.focus();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mengirim ulang kode OTP.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="relative flex flex-col items-center md:pl-44 lg:pl-52">
      {/* Mobile mascot */}
      <div className="mb-3 flex md:hidden items-center justify-center gap-3">
        <Image
          src="/images/mascots/peek.webp"
          alt="Maskot Warvis"
          width={92}
          height={92}
          className="animate-pixel-step-bob w-22 h-22 object-contain [image-rendering:pixelated]"
          priority
        />
        <div className="relative bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-2 shadow-[3px_3px_0_#00142F]">
          <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1">
            <span>Cek email ya!</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
          </p>
        </div>
      </div>

      {/* Main Pixel Card */}
      <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[10px_10px_0_#00142F] dark:shadow-[10px_10px_0_#030712]">
        {/* Desktop Mascot */}
        <div
          className="pointer-events-none hidden md:flex flex-col items-start absolute -left-[208px] lg:-left-[236px] bottom-8 z-20"
          aria-hidden="true"
        >
          <div className="mb-1 ml-4 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
            <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
              <span>{loading ? "Memverifikasi..." : "Cek email ya!"}</span>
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

        {/* Window Bar */}
        <div className="bg-[#00142F] px-6 py-3.5 border-b-[3px] border-[#00142F] flex items-center justify-between rounded-t-[3px]">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3.5 h-3.5 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3.5 h-3.5 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3.5 h-3.5 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-3 py-1 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            VERIFIKASI OTP
          </span>
        </div>

        <form onSubmit={handleVerify} className="p-6 sm:p-8 flex flex-col gap-5">
          <div className="space-y-1.5">
            <h1 className="font-headline text-[22px] sm:text-[24px] font-extrabold text-[#00142F] dark:text-white">
              Masukkan Kode OTP
            </h1>
            <p className="text-[14px] text-[#44474E] dark:text-slate-300 leading-relaxed">
              Kami telah mengirimkan kode verifikasi 6 digit ke{" "}
              <span className="font-bold text-[#00142F] dark:text-[#FDCC22] break-all">
                {email || "email Anda"}
              </span>
              . Periksa kotak masuk atau folder spam.
            </p>
          </div>

          {!initialEmail && (
            <div>
              <label
                htmlFor="otp-email"
                className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
              >
                Email Terdaftar
              </label>
              <input
                id="otp-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="budi@warung.id"
                className="min-h-[52px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-4 text-[15px] font-bold text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>
          )}

          {/* 6-digit OTP Boxes */}
          <div>
            <label className="mb-2 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Kode 6 Digit
            </label>
            <div className="grid grid-cols-6 gap-2 sm:gap-3" role="group" aria-label="Input kode OTP 6 digit">
              {digits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    inputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  maxLength={6}
                  aria-label={`Digit OTP ke-${index + 1}`}
                  value={digit}
                  onChange={(e) => updateDigit(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={handlePaste}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-14 sm:h-16 w-full text-center font-mono text-[22px] sm:text-[26px] font-extrabold border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] outline-none focus:bg-[#FEF9C3]/40 focus:ring-2 focus:ring-[#FDCC22] transition-colors"
                />
              ))}
            </div>
          </div>

          {notice && (
            <p
              role="status"
              className="border-2 border-[#15803D] bg-[#DCFCE7] dark:bg-emerald-950/50 dark:border-emerald-500 p-3 rounded-sm font-mono text-[12px] font-bold text-[#14532D] dark:text-emerald-200 shadow-[3px_3px_0_#00142F]"
            >
              {notice}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="border-2 border-[#DC2626] bg-[#FEE2E2] dark:bg-red-950/50 dark:border-red-500 p-3 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] dark:text-red-200 shadow-[3px_3px_0_#00142F]"
            >
              ! {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || verified || code.length !== OTP_LENGTH}
            className="w-full min-h-[58px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] px-6 font-headline text-[17px] font-extrabold text-[#00142F] shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
          >
            {verified
              ? "BERHASIL! MENGARAHKAN..."
              : loading
              ? "MEMVERIFIKASI..."
              : "VERIFIKASI"}
          </button>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 border-t-2 border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#111C35] font-headline text-[13px] font-bold text-[#00142F] dark:text-white shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-[#FDCC22] dark:hover:text-[#00142F] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
            >
              <MaterialIcon name="refresh" className="material-symbols-outlined text-[18px]" />
              {resending
                ? "Mengirim..."
                : cooldown > 0
                ? `Kirim Ulang Kode OTP (${cooldown} dtk)`
                : "Kirim Ulang Kode OTP"}
            </button>

            <Link
              href="/daftar"
              className="font-mono text-[12px] font-bold text-[#44474E] dark:text-slate-300 underline underline-offset-4 hover:text-[#00142F] dark:hover:text-[#FDCC22]"
            >
              ← Ubah email / Daftar ulang
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
