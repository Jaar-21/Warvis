"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const isDevelopment = process.env.NODE_ENV !== "production";

export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusField, setFocusField] = useState<"idle" | "id" | "pw">("idle");
  const [idleMsgIdx, setIdleMsgIdx] = useState(0);
  const [typingState, setTypingState] = useState({ text: "", len: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const nextErrors: { identifier?: string; password?: string } = {};
    if (!identifier.trim()) {
      nextErrors.identifier = "Email atau username wajib diisi.";
    }
    if (!password) {
      nextErrors.password = "Password wajib diisi.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || "Email/username atau password tidak sesuai.");
      }
      router.replace("/");
      router.refresh();
    } catch (caught) {
      const rawMsg = caught instanceof Error ? caught.message : "";
      if (!rawMsg || /failed to fetch|networkerror|load failed|json/i.test(rawMsg)) {
        setError("Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.");
      } else {
        setError(rawMsg);
      }
    } finally {
      setLoading(false);
    }
  }

  const idleMessages = [
    "Halo Bos! Siap jualan?",
    "Stok & kasir aman!",
    "Yuk cek toko hari ini!",
  ];

  const bubbleText = loading
    ? "Buka pintu..."
    : focusField === "pw"
    ? "Sandi aman!"
    : focusField === "id"
    ? "Siapa nih?"
    : idleMessages[idleMsgIdx % idleMessages.length];

  useEffect(() => {
    const timer = window.setInterval(() => {
      setIdleMsgIdx((prev) => (prev + 1) % 3);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const typedLen = typingState.text === bubbleText ? typingState.len : 0;

  useEffect(() => {
    if (typedLen >= bubbleText.length) return;
    const t = window.setTimeout(() => {
      setTypingState({ text: bubbleText, len: typedLen + 1 });
    }, 45);
    return () => window.clearTimeout(t);
  }, [typedLen, bubbleText]);

  const typedBubble = bubbleText.slice(0, typedLen);

  return (
    <div className="relative flex flex-col items-center md:mt-20 md:pl-[188px] lg:pl-[228px]">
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

      {/* Main Laptop-Sized White Pixel Card */}
      <div className="relative z-10 w-full bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[10px_10px_0_#00142F] dark:shadow-[10px_10px_0_#030712]">
        {/* 4 Specialist Agents spread evenly across TOP of the tablet with English pixel name bubbles (Desktop) */}
        <div
          className="pointer-events-none hidden md:flex items-end justify-between inset-x-8 absolute -top-[92px] z-20"
          aria-hidden="true"
        >
          {[
            { src: "/images/mascots/analyst.png", name: "Stock Analyst", delay: "0s" },
            { src: "/images/mascots/map.png", name: "Price Scout", delay: "0.18s" },
            { src: "/images/mascots/intake.png", name: "Intake Bot", delay: "0.36s" },
            { src: "/images/mascots/promo.png", name: "Promo Guard", delay: "0.54s" },
          ].map((ag, idx) => (
            <div key={ag.name} className="relative flex flex-col items-center">
              <span
                className="animate-pixel-sparkle absolute -left-3 top-6 w-2 h-2 bg-[#FDCC22] border border-[#00142F]"
                style={{ animationDelay: `${idx * 0.35}s` }}
              />
              <span
                className="animate-pixel-sparkle absolute -right-3 bottom-3 w-2 h-2 bg-[#38BDF8] border border-[#00142F]"
                style={{ animationDelay: `${idx * 0.35 + 0.25}s` }}
              />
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
          className="pointer-events-none hidden md:flex flex-col items-start absolute -left-[186px] lg:-left-[226px] bottom-5 z-20"
          aria-hidden="true"
        >
          {/* Floating Pixel Sparkles around Warvis */}
          <span className="animate-pixel-sparkle absolute left-2 top-16 w-2.5 h-2.5 bg-[#38BDF8] border border-[#00142F]" />
          <span
            className="animate-pixel-sparkle absolute left-8 top-28 w-3 h-3 bg-[#FDCC22] border border-[#00142F]"
            style={{ animationDelay: "0.45s" }}
          />
          <span
            className="animate-pixel-sparkle absolute right-10 top-12 w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]"
            style={{ animationDelay: "0.9s" }}
          />
          <span
            className="animate-pixel-sparkle absolute left-4 bottom-8 w-2.5 h-2.5 bg-[#4ADE80] border border-[#00142F]"
            style={{ animationDelay: "1.2s" }}
          />

          <div className="relative mb-2 ml-4 bg-white dark:bg-[#0D1629] border-2 border-[#FDCC22] rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#FDCC22]">
            <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
              <span>{typedBubble}</span>
              <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
            </p>
            <span className="absolute left-1/2 -bottom-[7px] -translate-x-1/2 w-3 h-3 bg-white dark:bg-[#0D1629] border-r-2 border-b-2 border-[#FDCC22] rotate-45" />
          </div>
          <Image
            src="/images/mascots/peek.webp"
            alt=""
            width={280}
            height={280}
            className="animate-pixel-step-bob w-[180px] h-[180px] lg:w-[220px] lg:h-[220px] object-contain [image-rendering:pixelated] [filter:drop-shadow(2px_0_0_#FDCC22)_drop-shadow(-2px_0_0_#FDCC22)_drop-shadow(0_2px_0_#FDCC22)_drop-shadow(0_-2px_0_#FDCC22)]"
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
            MASUK TOKO
          </span>
        </div>

        <form onSubmit={submit} noValidate className="p-4 sm:p-7 flex flex-col gap-4">
          <div className="flex flex-col items-center justify-center gap-3 pb-3 border-b-2 border-dashed border-[#00142F]/15 dark:border-slate-600">
            <img
              src="/images/warvis-logo.svg"
              alt="WARVIS"
              className="h-11 sm:h-12 w-auto object-contain [image-rendering:pixelated]"
            />
            <div className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
              <span className="min-h-8 px-4 py-1 rounded-sm font-mono text-[12px] font-extrabold bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] flex items-center">
                Masuk
              </span>
              <Link
                href="/daftar"
                className="min-h-8 px-4 py-1 rounded-sm font-mono text-[12px] font-bold bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70 flex items-center transition-colors"
              >
                Daftar Sekarang
              </Link>
            </div>
          </div>
          <div>
            <label
              htmlFor="login-identifier"
              className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
            >
              Email / Username
            </label>
            <input
              id="login-identifier"
              autoComplete="username"
              placeholder="pemilik@warung.id"
              value={identifier}
              aria-invalid={Boolean(fieldErrors.identifier)}
              aria-describedby={fieldErrors.identifier ? "login-identifier-error" : undefined}
              onFocus={() => setFocusField("id")}
              onBlur={() => setFocusField("idle")}
              onChange={(event) => {
                setIdentifier(event.target.value);
                if (fieldErrors.identifier) setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
              }}
              className={`min-h-[54px] w-full border-2 rounded-md px-4 text-[16px] sm:text-[17px] font-bold text-[#00142F] dark:text-white placeholder:text-[#475569] dark:placeholder:text-[#94A3B8] shadow-[4px_4px_0_#00142F] outline-none transition-all ${
                fieldErrors.identifier
                  ? "border-[#DC2626] bg-[#FEE2E2]/40 dark:bg-[#1E1420]"
                  : focusField === "id"
                  ? "border-[#00142F] dark:border-slate-500 bg-[#FEF9C3]/35 dark:bg-[#162544]"
                  : "border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120]"
              }`}
            />
            {fieldErrors.identifier && (
              <p id="login-identifier-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                {fieldErrors.identifier}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
            >
              Password
            </label>
            <div className="flex shadow-[4px_4px_0_#00142F] rounded-md">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Masukkan password"
                value={password}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                onFocus={() => setFocusField("pw")}
                onBlur={() => setFocusField("idle")}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                className={`min-h-[54px] min-w-0 flex-1 border-2 border-r-0 rounded-l-md px-4 text-[17px] sm:text-[18px] font-bold text-[#00142F] dark:text-white placeholder:text-[#475569] placeholder:font-medium dark:placeholder:text-[#94A3B8] outline-none transition-all ${
                  fieldErrors.password
                    ? "border-[#DC2626] bg-[#FEE2E2]/40 dark:bg-[#1E1420]"
                    : focusField === "pw"
                    ? "border-[#00142F] dark:border-slate-500 bg-[#FEF9C3]/35 dark:bg-[#162544]"
                    : "border-[#00142F] dark:border-slate-500 bg-white dark:bg-[#0B1120]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="min-h-[54px] min-w-[54px] border-2 border-[#00142F] dark:border-slate-500 rounded-r-md bg-[#F1F5F9] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center transition-colors"
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              >
                <MaterialIcon name={showPassword ? "visibility_off" : "visibility"} className="material-symbols-outlined text-[22px]" />
              </button>
            </div>
            {fieldErrors.password && (
              <p id="login-password-error" role="alert" className="mt-1 font-body text-[12px] font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="flex justify-end -mt-1">
            <Link
              href="/lupa-password"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F] dark:border-slate-500 rounded-sm font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
            >
              Lupa password →
            </Link>
          </div>

          {error && (
            <p role="alert" className="border-2 border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
              ! {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[54px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] px-6 font-headline text-[17px] font-extrabold text-[#00142F] shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
          >
            {loading ? "MEMBUKA PINTU..." : "MASUK →"}
          </button>

          {isDevelopment && (
            <button
              type="button"
              onClick={() => {
                setIdentifier("pemilik@warvis.test");
                setPassword("Warvis123!");
              }}
              className="min-h-9 w-full border-2 border-dashed border-[#00142F]/35 dark:border-slate-500 rounded-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-3 font-mono text-[11px] font-bold text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3] cursor-pointer"
            >
              [DEV] Isi Akun Demo
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
