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
    <div className="relative flex flex-col items-center md:pr-16">
      {/* Mobile mascot (no bg, peeking from top) */}
      <div className="mb-3 flex md:hidden items-center justify-center gap-3">
        <Image
          src={mascotSrc}
          alt="Maskot Warvis"
          width={96}
          height={96}
          className="animate-pixel-step-bob w-24 h-24 object-contain [image-rendering:pixelated] drop-shadow-[3px_3px_0_#00142F]"
          priority
        />
        <div className="relative bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-2 shadow-[3px_3px_0_#00142F]">
          <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1">
            <span>{bubbleText}</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
          </p>
        </div>
      </div>

      {/* Laptop POV: Giant no-bg Warvis peeking out from behind right side of card */}
      <div
        className="pointer-events-none hidden md:flex flex-col items-center absolute -right-24 bottom-8 z-0"
        aria-hidden="true"
      >
        <div className="mb-1 ml-10 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
          <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
            <span>{bubbleText}</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
          </p>
        </div>
        <Image
          src={mascotSrc}
          alt=""
          width={240}
          height={240}
          className="animate-pixel-peek w-56 h-56 lg:w-64 lg:h-64 object-contain [image-rendering:pixelated] drop-shadow-[4px_4px_0_#00142F]"
          priority
        />
      </div>

      {/* Main Laptop-Sized White Pixel Card */}
      <div className="relative z-10 w-full bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden">
        {/* Clean Pixel Window Bar */}
        <div className="bg-[#00142F] px-5 py-3 border-b-[3px] border-[#00142F] flex items-center justify-between">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3 h-3 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3 h-3 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-2.5 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            MASUK TOKO
          </span>
        </div>

        <form onSubmit={submit} className="p-6 sm:p-9 flex flex-col gap-6">
          <div>
            <label
              htmlFor="login-identifier"
              className="mb-2 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
            >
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
              className={`min-h-16 w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md px-5 text-[18px] font-bold text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] outline-none transition-all ${
                focusField === "id"
                  ? "bg-[#FEF9C3]/35 dark:bg-[#162544] ring-2 ring-[#FDCC22]"
                  : "bg-white dark:bg-[#0B1120]"
              }`}
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-2 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200"
            >
              Password
            </label>
            <div className="flex shadow-[3px_3px_0_#00142F] rounded-md">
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
                className={`min-h-16 min-w-0 flex-1 border-2 border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-md px-5 text-[20px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none transition-all ${
                  focusField === "pw"
                    ? "bg-[#FEF9C3]/35 dark:bg-[#162544] ring-2 ring-[#FDCC22]"
                    : "bg-white dark:bg-[#0B1120]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="min-h-16 min-w-16 border-2 border-[#00142F] dark:border-slate-500 rounded-r-md bg-[#F1F5F9] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center transition-colors"
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
              >
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  {showPassword ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>

          {error && (
            <p role="alert" className="border-2 border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
              ! {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-16 border-2 border-[#00142F] rounded-md bg-[#FDCC22] px-6 font-headline text-[18px] font-extrabold text-[#00142F] shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "MEMBUKA PINTU..." : "MASUK →"}
            </button>

            <Link
              href="/daftar"
              className="min-h-16 inline-flex items-center justify-center gap-1.5 px-6 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[15px] font-extrabold shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all whitespace-nowrap"
            >
              <span>+</span>
              <span>Daftar Sekarang</span>
            </Link>
          </div>

          {isDevelopment && (
            <button
              type="button"
              onClick={() => {
                setIdentifier("pemilik@warvis.test");
                setPassword("Warvis123!");
              }}
              className="min-h-10 w-full border-2 border-dashed border-[#00142F]/35 dark:border-slate-500 rounded-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-3 font-mono text-[11px] font-bold text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3] cursor-pointer"
            >
              [DEV] Isi Akun Demo
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
