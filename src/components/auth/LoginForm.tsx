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
      {/* Pixel Sprite Stage + Speech Bubble */}
      <div className="mb-6 flex items-center justify-center gap-4">
        <div className="relative flex flex-col items-center">
          <span
            className="animate-pixel-sparkle absolute -left-4 -top-2 h-2.5 w-2.5 bg-[#FDCC22]"
            aria-hidden="true"
          />
          <span
            className="animate-pixel-sparkle absolute -right-3 top-2 h-2 w-2 bg-[#4ADE80]"
            style={{ animationDelay: "0.7s" }}
            aria-hidden="true"
          />

          {/* Stepped 8-bit bouncing Warvis */}
          <div className="animate-pixel-step-bob relative z-10 w-24 h-24 rounded-sm bg-[#0B2042] border-[3px] border-[#FDCC22] shadow-[4px_4px_0_#000000] p-1.5 flex items-center justify-center">
            <Image
              src={mascotSrc}
              alt="Maskot Warvis"
              width={84}
              height={84}
              className="w-full h-full object-contain [image-rendering:pixelated]"
              priority
            />
          </div>
          {/* Pixel ground shadow pulsing under Warvis */}
          <div
            className="animate-pixel-shadow-pulse mt-2 h-2 w-16 bg-black/70 rounded-none"
            aria-hidden="true"
          />
        </div>

        {/* Retro Pixel Speech Bubble */}
        <div className="relative bg-[#0B2042] border-[3px] border-[#FDCC22] rounded-sm px-4 py-2.5 shadow-[4px_4px_0_#000000]">
          <span
            className="absolute -left-[10px] top-1/2 -translate-y-1/2 w-0 h-0 border-y-[7px] border-y-transparent border-r-[8px] border-r-[#FDCC22]"
            aria-hidden="true"
          />
          <p className="font-mono text-[13px] font-extrabold text-white tracking-wide flex items-center gap-1">
            <span>{bubbleText}</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3.5 bg-[#FDCC22]" aria-hidden="true" />
          </p>
        </div>
      </div>

      {/* Big Chunky Pixel Inputs directly on dark navy canvas */}
      <form onSubmit={submit} className="w-full flex flex-col gap-5">
        <div>
          <label
            htmlFor="login-identifier"
            className="mb-2 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#FDCC22]"
          >
            <span className="inline-block w-2 h-2 bg-[#FDCC22]" aria-hidden="true" />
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
            className={`min-h-16 w-full border-[3px] rounded-sm bg-white px-5 text-[18px] font-bold text-[#00142F] shadow-[5px_5px_0_#000000] outline-none transition-all ${
              focusField === "id"
                ? "border-[#FDCC22] border-l-[10px]"
                : "border-[#00142F]"
            }`}
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-2 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#FDCC22]"
          >
            <span className="inline-block w-2 h-2 bg-[#FDCC22]" aria-hidden="true" />
            Password
          </label>
          <div className="flex shadow-[5px_5px_0_#000000] rounded-sm">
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
              className={`min-h-16 min-w-0 flex-1 border-[3px] border-r-0 rounded-l-sm bg-white px-5 text-[20px] font-bold tracking-wider text-[#00142F] outline-none transition-all ${
                focusField === "pw"
                  ? "border-[#FDCC22] border-l-[10px]"
                  : "border-[#00142F]"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className={`min-h-16 min-w-16 border-[3px] rounded-r-sm bg-[#E2E8F0] text-[#00142F] hover:bg-[#FEF9C3] cursor-pointer flex items-center justify-center transition-colors ${
                focusField === "pw" ? "border-[#FDCC22]" : "border-[#00142F]"
              }`}
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            >
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                {showPassword ? "visibility_off" : "visibility"}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="border-[3px] border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[4px_4px_0_#000000]">
            ! {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-1 min-h-16 w-full border-[3px] border-[#00142F] border-b-[6px] rounded-sm bg-[#FDCC22] px-6 font-headline text-[18px] font-extrabold uppercase tracking-wider text-[#00142F] shadow-[5px_5px_0_#000000] hover:brightness-105 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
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
            className="min-h-11 w-full border-2 border-dashed border-[#FDCC22]/60 rounded-sm bg-[#0B2042] px-3 font-mono text-[12px] font-bold text-white hover:bg-[#133261] cursor-pointer"
          >
            [DEV] Isi Akun Demo
          </button>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <span className="font-mono text-[12px] text-slate-300">Pemain baru?</span>
          <Link
            href="/daftar"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[4px_4px_0_#000000] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
          >
            <span>+</span>
            <span>Daftar Sekarang</span>
          </Link>
        </div>
      </form>
    </div>
  );
}
