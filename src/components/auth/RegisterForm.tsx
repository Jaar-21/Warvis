"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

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
    "min-h-[56px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]";

  return (
    <div className="relative flex flex-col items-center md:pl-44 lg:pl-52">
      {/* Mobile mascot (no bg) */}
      <div className="mb-3 flex md:hidden items-center justify-center gap-3">
        <Image
          src="/images/mascots/peek.png"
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
        {/* Laptop POV: Giant no-bg Warvis peeking from the LEFT edge, hands gripping card */}
        <div
          className="pointer-events-none hidden md:flex flex-col items-start absolute -left-[208px] lg:-left-[236px] bottom-8 z-20"
          aria-hidden="true"
        >
          <div className="mb-1 ml-4 bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3.5 py-1.5 shadow-[3px_3px_0_#00142F]">
            <p className="font-mono text-[12px] font-extrabold text-[#00142F] dark:text-white flex items-center gap-1 whitespace-nowrap">
              <span>{loading ? "Menyiapkan..." : "Buka warung!"}</span>
              <span className="animate-pixel-cursor inline-block w-2 h-3 bg-[#FDCC22] border border-[#00142F]" />
            </p>
          </div>
          <Image
            src="/images/mascots/peek.png"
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
            DAFTAR TOKO
          </span>
        </div>

        <form onSubmit={submit} className="p-7 sm:p-9 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor="register-name" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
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
            <label htmlFor="register-email" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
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
            <label htmlFor="register-store" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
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
            <label htmlFor="register-province" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
              Provinsi
            </label>
            <select
              id="register-province"
              required
              value={province}
              onChange={(e) => changeProvince(e.target.value)}
              className={inputClass}
            >
              {PROVINCE_NAMES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="register-county" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
              Kabupaten / Kota
            </label>
            <select
              id="register-county"
              required
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              className={inputClass}
            >
              {counties.map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="register-password" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
              Password (min. 8 karakter)
            </label>
            <div className="flex shadow-[3px_3px_0_#00142F] rounded-md">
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
                className="min-h-[56px] min-w-0 flex-1 border-2 border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-md bg-white dark:bg-[#0B1120] px-4 text-[18px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="min-h-[56px] min-w-[56px] border-2 border-[#00142F] dark:border-slate-500 rounded-r-md bg-[#F1F5F9] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center transition-colors"
              >
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  {showPassword ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="register-confirm-password" className="mb-1.5 block font-headline text-[14px] font-bold text-[#00142F] dark:text-slate-200">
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
              className="min-h-[56px] w-full border-2 border-[#00142F] dark:border-slate-500 rounded-md bg-white dark:bg-[#0B1120] px-4 text-[18px] font-bold tracking-wider text-[#00142F] dark:text-white shadow-[3px_3px_0_#00142F] outline-none focus:bg-[#FEF9C3]/35 focus:ring-2 focus:ring-[#FDCC22]"
            />
          </div>

          {error && (
            <p role="alert" className="sm:col-span-2 border-2 border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
              ! {error}
            </p>
          )}

          <div className="sm:col-span-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-1">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-[62px] border-2 border-[#00142F] rounded-md bg-[#FDCC22] px-6 font-headline text-[18px] font-extrabold text-[#00142F] shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "MENGIRIM OTP..." : "DAFTAR SEKARANG →"}
            </button>

            <Link
              href="/login"
              className="min-h-[62px] inline-flex items-center justify-center px-7 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-md font-headline text-[16px] font-extrabold shadow-[4px_4px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all whitespace-nowrap"
            >
              Masuk →
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
