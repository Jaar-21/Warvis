"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const isDevelopment = process.env.NODE_ENV !== "production";

export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusField, setFocusField] = useState<"idle" | "id" | "pw">("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Login gagal.");
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Login gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  const mascotSrc =
    loading
      ? "/images/mascots/cashier.png"
      : focusField === "pw"
      ? "/images/mascots/analyst.png"
      : "/images/mascots/wave.png";

  const bubbleText = loading
    ? "Buka pintu..."
    : focusField === "pw"
    ? "Sandi aman!"
    : focusField === "id"
    ? "Siapa nih?"
    : "Halo Bos!";

  return (
    <div className="flex flex-col items-center">
      {/* Animated Pixel Warvis + Speech Bubble */}
      <div className="mb-5 flex items-center justify-center gap-4">
        <div className="relative flex flex-col items-center">
          <div className="animate-pixel-step-bob relative z-10 w-24 h-24 rounded-sm bg-[#00142F] border-[3px] border-[#00142F] shadow-[4px_4px_0_#FDCC22] p-1.5 flex items-center justify-center">
            <Image
              src={mascotSrc}
              alt="Maskot Warvis"
              width={84}
              height={84}
              className="w-full h-full object-contain [image-rendering:pixelated]"
              priority
            />
          </div>
          <div
            className="animate-pixel-shadow-pulse mt-2 h-2 w-16 bg-[#00142F]/25 dark:bg-black/60"
            aria-hidden="true"
          />
        </div>

        <div className="relative bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm px-4 py-2.5 shadow-[4px_4px_0_#00142F]">
          <span
            className="absolute -left-[10px] top-1/2 -translate-y-1/2 w-0 h-0 border-y-[7px] border-y-transparent border-r-[8px] border-r-[#00142F]"
            aria-hidden="true"
          />
          <p className="font-mono text-[13px] font-extrabold text-[#00142F] dark:text-white tracking-wide flex items-center gap-1">
            <span>{bubbleText}</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
          </p>
        </div>
      </div>

      {/* Pixel Window Card */}
      <div className="w-full bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden">
        {/* Retro Pixel Window Bar (no WARVIS title) */}
        <div className="bg-[#00142F] px-4 py-2.5 border-b-[3px] border-[#00142F] flex items-center justify-between">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-3 h-3 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-2 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-extrabold rounded-sm">
            MASUK TOKO
          </span>
        </div>

        <form onSubmit={submit} className="p-6 sm:p-7 flex flex-col gap-5">
          <div>
            <label
              htmlFor="login-identifier"
              className="mb-2 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200"
            >
              <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
              Email / Username
            </label>
            <input
              id="login-identifier"
              autoComplete="username"
              required
              placeholder="pemilik@warung.id"
              value={identifier}
              onFocus={() => setFocusField("id")}
              onBlur={() => setFocusField("idle")}
              onChange={(event) => setIdentifier(event.target.value)}
              className={`min-h-16 w-full border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm px-5 text-[18px] font-bold text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] outline-none transition-all ${
                focusField === "id"
                  ? "bg-[#FEF9C3]/40 dark:bg-[#162544] border-l-[10px] border-l-[#FDCC22]"
                  : "bg-[#F8FAFC] dark:bg-[#0B1120]"
              }`}
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-2 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200"
            >
              <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
              Password
            </label>
            <div className="flex shadow-[4px_4px_0_#00142F] rounded-sm">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                placeholder="••••••••"
                value={password}
                onFocus={() => setFocusField("pw")}
                onBlur={() => setFocusField("idle")}
                onChange={(event) => setPassword(event.target.value)}
                className={`min-h-16 min-w-0 flex-1 border-[3px] border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-sm px-5 text-[20px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none transition-all ${
                  focusField === "pw"
                    ? "bg-[#FEF9C3]/40 dark:bg-[#162544] border-l-[10px] border-l-[#FDCC22]"
                    : "bg-[#F8FAFC] dark:bg-[#0B1120]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="min-h-16 min-w-16 border-[3px] border-[#00142F] dark:border-slate-500 rounded-r-sm bg-[#E2E8F0] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center transition-colors"
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              >
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  {showPassword ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="border-[3px] border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
              ! {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-1 min-h-16 w-full border-[3px] border-[#00142F] border-b-[6px] rounded-sm bg-[#FDCC22] px-6 font-headline text-[18px] font-extrabold uppercase tracking-wider text-[#00142F] shadow-[5px_5px_0_#00142F] hover:brightness-105 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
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
              className="min-h-10 w-full border-2 border-dashed border-[#00142F]/40 dark:border-slate-500 rounded-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-3 font-mono text-[11px] font-bold text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3] cursor-pointer"
            >
              [DEV] Isi Akun Demo
            </button>
          )}

          <div className="pt-2 border-t-2 border-dashed border-[#00142F]/20 dark:border-slate-700 flex flex-wrap items-center justify-center gap-3">
            <span className="font-mono text-[12px] font-bold text-[#475569] dark:text-slate-300">
              Pemain baru?
            </span>
            <Link
              href="/daftar"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
            >
              <span>+</span>
              <span>Daftar Sekarang</span>
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
