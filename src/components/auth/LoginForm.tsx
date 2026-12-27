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

  return (
    <div className="flex flex-col">
      {/* Animated Pixel Warvis Stage */}
      <div className="relative bg-[#00142F] px-6 py-5 border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-center gap-4 overflow-hidden">
        <span
          className="animate-pixel-sparkle absolute left-6 top-4 h-2 w-2 bg-[#FDCC22]"
          aria-hidden="true"
        />
        <span
          className="animate-pixel-sparkle absolute right-8 bottom-4 h-2 w-2 bg-[#38BDF8]"
          style={{ animationDelay: "0.9s" }}
          aria-hidden="true"
        />
        <div className="relative shrink-0 animate-mascot-bob">
          <div className="w-20 h-20 rounded-md bg-[#0A2246] border-2 border-[#FDCC22] shadow-[3px_3px_0_#FDCC22] p-1.5 flex items-center justify-center">
            <Image
              src={mascotSrc}
              alt="Maskot Warvis"
              width={68}
              height={68}
              className="w-full h-full object-contain [image-rendering:pixelated]"
              priority
            />
          </div>
          <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 bg-[#4ADE80] text-[#00142F] border border-[#00142F] font-mono text-[9px] font-extrabold rounded-sm">
            ON
          </span>
        </div>

        <div className="text-left">
          <h1 className="font-headline text-[28px] font-extrabold tracking-tight text-white leading-none">
            WARVIS
          </h1>
          <p className="mt-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#FDCC22]">
            {loading ? "MEMERIKSA AKSES..." : focusField === "pw" ? "MASUKKAN SANDI" : "MASUK WARUNG"}
          </p>
        </div>
      </div>

      {/* Centered Form */}
      <form onSubmit={submit} className="p-6 flex flex-col gap-4">
        <div>
          <label htmlFor="login-identifier" className="mb-1.5 block font-label text-[12px] font-bold uppercase tracking-wide text-[#00142F] dark:text-slate-200">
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
            className="min-h-14 w-full border-2 border-[#00142F] dark:border-slate-500 rounded-sm bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] outline-none focus:ring-2 focus:ring-[#FDCC22]"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="mb-1.5 block font-label text-[12px] font-bold uppercase tracking-wide text-[#00142F] dark:text-slate-200">
            Password
          </label>
          <div className="flex shadow-[3px_3px_0_#00142F] dark:shadow-[3px_3px_0_#030712] rounded-sm">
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
              className="min-h-14 min-w-0 flex-1 border-2 border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-sm bg-white dark:bg-[#0B1120] px-4 text-[18px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none focus:ring-2 focus:ring-[#FDCC22]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="min-h-14 min-w-14 border-2 border-[#00142F] dark:border-slate-500 rounded-r-sm bg-light-surface-container-low dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FEF9C3] dark:hover:bg-slate-800 cursor-pointer flex items-center justify-center"
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                {showPassword ? "visibility_off" : "visibility"}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="border-2 border-[#DC2626] bg-[#FEE2E2] dark:bg-red-950 p-3 rounded-sm text-[12px] font-bold text-[#991B1B] dark:text-red-200">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-1 min-h-14 w-full border-2 border-[#00142F] rounded-sm bg-[#FDCC22] px-4 font-headline text-[16px] font-extrabold uppercase tracking-wide text-[#00142F] shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
        >
          {loading ? "Memeriksa..." : "Masuk →"}
        </button>

        {isDevelopment && (
          <button
            type="button"
            onClick={() => {
              setIdentifier("pemilik@warvis.test");
              setPassword("Warvis123!");
            }}
            className="min-h-10 w-full border-2 border-dashed border-[#00142F]/50 dark:border-slate-500 rounded-sm bg-light-surface-container-low dark:bg-[#111C35] px-3 font-mono text-[11px] font-bold text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3] dark:hover:bg-slate-800 cursor-pointer"
          >
            Isi Akun Demo (pemilik@warvis.test)
          </button>
        )}

        <p className="text-center font-body text-[13px] text-[var(--text-secondary)]">
          Belum punya warung?{" "}
          <Link href="/daftar" className="font-bold text-[#00142F] underline underline-offset-4 hover:text-[#B45309] dark:text-[#FDCC22]">
            Daftar Sekarang
          </Link>
        </p>
      </form>
    </div>
  );
}
