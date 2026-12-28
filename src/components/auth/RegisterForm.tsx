"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";
import { PixelSelect } from "@/components/ui/PixelSelect";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [storeName, setStoreName] = useState("");
  const [province, setProvince] = useState(PROVINCE_NAMES[0] ?? "DI Yogyakarta");
  const counties = useMemo(() => PROVINCE_MAPS[province]?.counties ?? [], [province]);
  const [county, setCounty] = useState(counties[0]?.name ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function changeProvince(value: string) {
    setProvince(value);
    setCounty(PROVINCE_MAPS[value]?.counties[0]?.name ?? "");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, confirmPassword, storeName, province, county }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Registrasi gagal.");
      if (result.requiresOtp) {
        const targetEmail = encodeURIComponent(result.email || email.trim().toLowerCase());
        router.push(`/verify-otp?email=${targetEmail}`);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Registrasi gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "min-h-[44px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-3 text-[14px] font-bold text-[#00142F] dark:text-white shadow-[2px_2px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]";

  return (
    <div className="relative flex flex-col items-center lg:pl-[156px]">
      {/* Mobile & tablet mascot (no overlap) */}
      <div className="mb-3 flex lg:hidden items-center justify-center gap-3">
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
            <span>Buka warung baru!</span>
            <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
          </p>
        </div>
      </div>

      {/* Main Laptop-Sized White Pixel Card (matching Login) */}
      <div className="relative z-10 w-full bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[10px_10px_0_#00142F] dark:shadow-[10px_10px_0_#030712]">
        {/* 4 Specialist Agents spread evenly across TOP of the tablet with English pixel name bubbles (Desktop) */}
        <div
          className="pointer-events-none hidden lg:flex items-end justify-between inset-x-8 absolute -top-[86px] z-20"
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

        {/* Laptop POV: Giant no-bg Warvis peeking from the LEFT edge, hands gripping card */}
        <div
          className="pointer-events-none hidden lg:flex flex-col items-start absolute -left-[228px] bottom-8 z-20"
          aria-hidden="true"
        >
          <div className="mb-1 ml-4 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
            <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
              <span>{loading ? "Menyiapkan..." : "Buka warung!"}</span>
              <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
            </p>
          </div>
          <Image
            src="/images/mascots/peek.webp"
            alt=""
            width={260}
            height={260}
            className="animate-pixel-step-bob w-[250px] h-[250px] object-contain [image-rendering:pixelated]"
            priority
          />
        </div>

        {/* Clean Pixel Window Bar */}
        <div className="bg-[#00142F] px-5 py-2.5 border-b-[3px] border-[#00142F] flex items-center justify-between rounded-t-[3px]">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3.5 h-3.5 bg-[#FF6B6B] border border-black inline-block" />
            <span className="w-3.5 h-3.5 bg-[#FDCC22] border border-black inline-block" />
            <span className="w-3.5 h-3.5 bg-[#4ADE80] border border-black inline-block" />
          </div>
          <span className="px-3 py-1 bg-[#FDCC22] text-[#00142F] font-mono text-[11px] font-extrabold rounded-sm">
            DAFTAR TOKO
          </span>
        </div>

        <form onSubmit={submit} className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 flex flex-col items-center justify-center gap-3 pb-3 border-b-2 border-dashed border-[#00142F]/15 dark:border-slate-600">
            <img
              src="/images/warvis-logo.svg"
              alt="WARVIS"
              className="h-10 sm:h-11 w-auto object-contain [image-rendering:pixelated]"
            />
            <div className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]">
              <Link
                href="/login"
                className="min-h-8 px-4 py-1 rounded-sm font-mono text-[12px] font-bold bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70 flex items-center transition-colors"
              >
                Masuk
              </Link>
              <span className="min-h-8 px-4 py-1 rounded-sm font-mono text-[12px] font-extrabold bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F] flex items-center">
                Daftar Sekarang
              </span>
            </div>
          </div>
          <div>
            <label htmlFor="register-name" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Nama Lengkap
            </label>
            <input
              id="register-name"
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              placeholder="Pak Budi"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="register-email" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Email
            </label>
            <input
              id="register-email"
              required
              type="email"
              maxLength={150}
              autoComplete="email"
              placeholder="budi@warung.id"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="register-store" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Nama Toko / Warung
            </label>
            <input
              id="register-store"
              required
              minLength={2}
              maxLength={100}
              autoComplete="organization"
              placeholder="Toko Berkah Jaya"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="register-province" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Provinsi
            </label>
            <PixelSelect
              ariaLabel="Provinsi"
              value={province}
              onChange={(nextVal) => changeProvince(nextVal)}
              options={PROVINCE_NAMES.map((item) => ({
                value: item,
                label: item,
              }))}
            />
          </div>

          <div>
            <label htmlFor="register-county" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Kabupaten / Kota
            </label>
            <PixelSelect
              ariaLabel="Kabupaten / Kota"
              value={county}
              onChange={(nextVal) => setCounty(nextVal)}
              options={counties.map((item) => ({
                value: item.name,
                label: item.name,
              }))}
            />
          </div>

          <div>
            <label htmlFor="register-password" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Password (min. 8 karakter)
            </label>
            <div className="flex shadow-[2px_2px_0_#00142F] rounded-md">
              <input
                id="register-password"
                required
                type={showPassword ? "text" : "password"}
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 border-2 border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-md bg-white dark:bg-[#0B1120] px-3 text-[16px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="min-h-[44px] min-w-[44px] border-2 border-[#00142F] dark:border-slate-500 rounded-r-md bg-[#F1F5F9] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center transition-colors"
              >
                <MaterialIcon name={showPassword ? "visibility_off" : "visibility"} className="material-symbols-outlined text-[20px]" />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="register-confirm-password" className="mb-1 block font-headline text-[13px] font-bold text-[#00142F] dark:text-slate-200">
              Konfirmasi Password
            </label>
            <input
              id="register-confirm-password"
              required
              type={showPassword ? "text" : "password"}
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="min-h-[44px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-3 text-[16px] font-bold tracking-wider text-[#00142F] dark:text-white shadow-[2px_2px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
            />
          </div>

          {error && (
            <p role="alert" className="sm:col-span-2 border-2 border-[#DC2626] bg-[#FEE2E2] p-2.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
              ! {error}
            </p>
          )}

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] px-6 font-headline text-[15px] font-extrabold text-[#00142F] shadow-[3px_3px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "MENGIRIM OTP..." : "DAFTAR SEKARANG →"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
