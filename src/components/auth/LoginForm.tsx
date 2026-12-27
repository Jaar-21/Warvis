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
    <div className="flex flex-col items-center">
      {/* Animated Mascot Only (no white bg, no WARVIS banner) */}
      <div className="relative mb-5 flex items-center justify-center">
        <span
          className="animate-pixel-sparkle absolute -left-6 top-2 h-2.5 w-2.5 bg-[#FDCC22]"
          aria-hidden="true"
        />
        <span
          className="animate-pixel-sparkle absolute -right-6 bottom-3 h-2.5 w-2.5 bg-[#38BDF8]"
          style={{ animationDelay: "0.9s" }}
          aria-hidden="true"
        />
        <div className="animate-mascot-bob w-24 h-24 rounded-md bg-[#0A2246] border-2 border-[#FDCC22] shadow-[4px_4px_0_#FDCC22] p-2 flex items-center justify-center">
          <Image
            src={mascotSrc}
            alt="Maskot Warvis"
            width={80}
            height={80}
            className="w-full h-full object-contain [image-rendering:pixelated]"
            priority
          />
        </div>
      </div>

      {/* Centered Big Inputs directly on dark navy pixel canvas */}
      <form onSubmit={submit} className="w-full flex flex-col gap-5">
        <div>
          <label
            htmlFor="login-identifier"
            className="mb-2 block font-mono text-[13px] font-bold uppercase tracking-wider text-white"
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
            className="min-h-16 w-full border-2 border-[#00142F] rounded-sm bg-white px-5 text-[18px] font-bold text-[#00142F] shadow-[4px_4px_0_#000000] outline-none focus:ring-4 focus:ring-[#FDCC22]"
          />
        </div>

        <div>
          <label
            htmlFor="login-password"
            className="mb-2 block font-mono text-[13px] font-bold uppercase tracking-wider text-white"
          >
            Password
          </label>
          <div className="flex shadow-[4px_4px_0_#000000] rounded-sm">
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
              className="min-h-16 min-w-0 flex-1 border-2 border-r-0 border-[#00142F] rounded-l-sm bg-white px-5 text-[20px] font-bold tracking-wider text-[#00142F] outline-none focus:ring-4 focus:ring-[#FDCC22]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="min-h-16 min-w-16 border-2 border-[#00142F] rounded-r-sm bg-[#F1F5F9] text-[#00142F] hover:bg-[#FEF9C3] cursor-pointer flex items-center justify-center"
              aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
            >
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                {showPassword ? "visibility_off" : "visibility"}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="border-2 border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm text-[13px] font-bold text-[#991B1B] shadow-[3px_3px_0_#000000]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-1 min-h-16 w-full border-2 border-[#00142F] rounded-sm bg-[#FDCC22] px-6 font-headline text-[18px] font-extrabold uppercase tracking-wide text-[#00142F] shadow-[4px_4px_0_#000000] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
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
            className="min-h-11 w-full border-2 border-dashed border-[#FDCC22]/60 rounded-sm bg-[#0A2246] px-3 font-mono text-[12px] font-bold text-white hover:bg-[#133261] cursor-pointer"
          >
            Isi Akun Demo (pemilik@warvis.test)
          </button>
        )}

        <div className="pt-1 flex items-center justify-center gap-3">
          <span className="font-body text-[13px] text-slate-300">Belum punya warung?</span>
          <Link
            href="/daftar"
            className="inline-flex items-center px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[3px_3px_0_#000000] hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
          >
            Daftar Sekarang
          </Link>
        </div>
      </form>
    </div>
  );
}
