"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

const AVATARS = [
  { id: "boss", label: "Si Bos", src: "/images/mascots/wave.png" },
  { id: "cashier", label: "Kasir Pro", src: "/images/mascots/cashier.png" },
  { id: "intake", label: "Juru Stok", src: "/images/mascots/intake.png" },
  { id: "analyst", label: "Ahli Cuan", src: "/images/mascots/analyst.png" },
];

export function RegisterForm() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [avatar, setAvatar] = useState(AVATARS[0]);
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

  const filledCount = [
    name.trim().length >= 2,
    email.trim().includes("@"),
    storeName.trim().length >= 2,
    Boolean(province && county),
    password.length >= 8,
    confirmPassword.length >= 8 && confirmPassword === password,
  ].filter(Boolean).length;
  const xpPct = Math.round((filledCount / 6) * 100);

  function goNext() {
    setError("");
    if (step === 1) {
      if (name.trim().length < 2) {
        setError("Isi nama pemain minimal 2 huruf.");
        return;
      }
      if (!email.trim().includes("@")) {
        setError("Masukkan email yang valid.");
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (storeName.trim().length < 2) {
        setError("Isi nama warung minimal 2 huruf.");
        return;
      }
      setStep(3);
    }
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
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Registrasi gagal. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "min-h-14 w-full border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-4 text-[16px] font-bold text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/40 focus:ring-2 focus:ring-[#FDCC22]";

  return (
    <div className="relative md:pr-16">
      {/* Giant no-bg peeking Warvis on right side for laptop POV */}
      <div
        className="pointer-events-none hidden md:flex flex-col items-center absolute -right-24 bottom-8 z-0"
        aria-hidden="true"
      >
        <Image
          src={avatar.src}
          alt=""
          width={240}
          height={240}
          className="animate-pixel-peek w-56 h-56 lg:w-64 lg:h-64 object-contain [image-rendering:pixelated] drop-shadow-[4px_4px_0_#00142F]"
        />
      </div>

      <div className="relative z-10 bg-white dark:bg-[#0D1629] border-[3px] border-[#00142F] dark:border-slate-500 rounded-md shadow-[8px_8px_0_#00142F] dark:shadow-[8px_8px_0_#030712] overflow-hidden flex flex-col">
      {/* Game Quest HUD Header */}
      <div className="bg-[#00142F] px-5 py-4 border-b-[3px] border-[#00142F] text-white">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 shrink-0 rounded-sm bg-[#0A2246] border-2 border-[#FDCC22] shadow-[3px_3px_0_#000000] p-1 animate-pixel-step-bob">
              <Image
                src={avatar.src}
                alt={avatar.label}
                width={56}
                height={56}
                className="w-full h-full object-contain [image-rendering:pixelated]"
              />
            </div>
            <div>
              <span className="inline-block px-2 py-0.5 bg-[#FDCC22] text-[#00142F] font-mono text-[10px] font-extrabold rounded-sm">
                STAGE {step} / 3
              </span>
              <h1 className="font-headline text-[22px] font-extrabold text-white mt-1 leading-none">
                {step === 1 ? "Buat Karakter" : step === 2 ? "Dirikan Warung" : "Kunci Akses"}
              </h1>
            </div>
          </div>

          <div className="text-right font-mono">
            <p className="text-[10px] font-bold text-[#FDCC22]">XP</p>
            <p className="text-[18px] font-extrabold text-[#4ADE80] tabular-nums">{xpPct}%</p>
          </div>
        </div>

        {/* Pixel XP Bar */}
        <div className="mt-3.5 h-3.5 w-full bg-[#061329] border-2 border-[#2B4570] rounded-sm overflow-hidden p-0.5">
          <div
            className="h-full bg-[#4ADE80] transition-all duration-300"
            style={{ width: `${Math.max(8, xpPct)}%` }}
          />
        </div>
      </div>

      <form onSubmit={submit} className="p-5 sm:p-6 flex flex-col gap-4">
        {step === 1 && (
          <>
            <div>
              <p className="mb-2 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
                Pilih Karakter
              </p>
              <div className="grid grid-cols-4 gap-2.5">
                {AVATARS.map((av) => {
                  const active = avatar.id === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setAvatar(av)}
                      className={`p-2.5 border-[3px] rounded-sm flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? "bg-[#FDCC22] border-[#00142F] text-[#00142F] shadow-[4px_4px_0_#00142F] -translate-y-0.5"
                          : "bg-[#F8FAFC] dark:bg-[#111C35] border-[#00142F]/40 dark:border-slate-600 text-[#00142F] dark:text-slate-200 hover:border-[#00142F]"
                      }`}
                    >
                      <Image
                        src={av.src}
                        alt={av.label}
                        width={40}
                        height={40}
                        className="w-10 h-10 object-contain [image-rendering:pixelated]"
                      />
                      <span className="font-mono text-[10px] font-extrabold truncate w-full text-center">
                        {av.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="register-name" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
                Nama Pemain
              </label>
              <input
                id="register-name"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
                placeholder="mis. Budi Santoso"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="register-email" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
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
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <label htmlFor="register-store" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
                Nama Warung / Toko
              </label>
              <input
                id="register-store"
                required
                minLength={2}
                maxLength={100}
                autoComplete="organization"
                placeholder="mis. Warung Berkah Jaya"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="register-province" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                  <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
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
                <label htmlFor="register-county" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                  <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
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
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <label htmlFor="register-password" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
                Password (min. 8 karakter)
              </label>
              <div className="flex shadow-[4px_4px_0_#00142F] rounded-sm">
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
                  className="min-h-16 min-w-0 flex-1 border-[3px] border-r-0 border-[#00142F] dark:border-slate-500 rounded-l-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-5 text-[20px] font-bold tracking-wider text-[#00142F] dark:text-white outline-none focus:bg-[#FEF9C3]/40 focus:ring-2 focus:ring-[#FDCC22]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                  className="min-h-16 min-w-16 border-[3px] border-[#00142F] dark:border-slate-500 rounded-r-sm bg-[#E2E8F0] dark:bg-[#111C35] text-[#00142F] dark:text-white hover:bg-[#FDCC22] hover:text-[#00142F] cursor-pointer flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    {showPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="register-confirm-password" className="mb-1.5 flex items-center gap-2 font-mono text-[12px] font-extrabold uppercase tracking-wider text-[#00142F] dark:text-slate-200">
                <span className="inline-block w-2.5 h-2.5 bg-[#FDCC22] border border-[#00142F]" aria-hidden="true" />
                Ulangi Password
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
                className="min-h-16 w-full border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm bg-[#F8FAFC] dark:bg-[#0B1120] px-5 text-[20px] font-bold tracking-wider text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] outline-none focus:bg-[#FEF9C3]/40 focus:ring-2 focus:ring-[#FDCC22]"
              />
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="border-[3px] border-[#DC2626] bg-[#FEE2E2] p-3.5 rounded-sm font-mono text-[12px] font-bold text-[#991B1B] shadow-[3px_3px_0_#00142F]">
            ! {error}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          {step > 1 && (
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep((s) => (s === 3 ? 2 : 1));
              }}
              className="min-h-14 px-5 border-[3px] border-[#00142F] dark:border-slate-500 rounded-sm bg-white dark:bg-[#111C35] font-headline text-[14px] font-extrabold text-[#00142F] dark:text-white shadow-[4px_4px_0_#00142F] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
            >
              ← Kembali
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={goNext}
              className="flex-1 min-h-14 border-[3px] border-[#00142F] border-b-[6px] rounded-sm bg-[#FDCC22] px-5 font-headline text-[16px] font-extrabold uppercase tracking-wider text-[#00142F] shadow-[5px_5px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer"
            >
              Lanjut →
            </button>
          ) : (
            <button
              type="submit"
              disabled={loading}
              className="flex-1 min-h-14 border-[3px] border-[#00142F] border-b-[6px] rounded-sm bg-[#4ADE80] px-5 font-headline text-[16px] font-extrabold uppercase tracking-wider text-[#00142F] shadow-[5px_5px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? "MENYIAPKAN WARUNG..." : "MULAI MAIN →"}
            </button>
          )}
        </div>

        <div className="pt-2 border-t-2 border-dashed border-[#00142F]/20 dark:border-slate-700 flex flex-wrap items-center justify-center gap-3">
          <span className="font-mono text-[12px] font-bold text-[#475569] dark:text-slate-300">
            Sudah punya akun?
          </span>
          <Link
            href="/login"
            className="inline-flex items-center px-4 py-2 bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] rounded-sm font-headline text-[13px] font-extrabold shadow-[3px_3px_0_#00142F] hover:brightness-105 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
          >
            Masuk →
          </Link>
        </div>
      </form>
      </div>
    </div>
  );
}
