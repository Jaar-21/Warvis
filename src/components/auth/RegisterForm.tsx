"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { PROVINCE_MAPS, PROVINCE_NAMES } from "@/lib/provinces";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [storeName, setStoreName] = useState("");
  const [province, setProvince] = useState(PROVINCE_NAMES[0] ?? "DI Yogyakarta");
  const counties = useMemo(() => PROVINCE_MAPS[province]?.counties ?? [], [province]);
  const [county, setCounty] = useState(counties[0]?.name ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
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

  function changeProvince(value: string) {
    setProvince(value);
    setCounty(PROVINCE_MAPS[value]?.counties[0]?.name ?? "");
  }

  const fieldClass =
    "min-h-11 w-full border-2 border-light-primary bg-white px-3 text-[13px] text-[#09111F] outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] dark:bg-[#0B1120] dark:text-white";

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor="register-name" className="mb-1 block font-label text-[12px] font-bold">Nama lengkap</label>
        <input id="register-name" required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="register-email" className="mb-1 block font-label text-[12px] font-bold">Email</label>
        <input id="register-email" required type="email" maxLength={150} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="register-password" className="mb-1 block font-label text-[12px] font-bold">Password (min. 8 karakter)</label>
        <div className="flex">
          <input id="register-password" required type={showPassword ? "text" : "password"} minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldClass} min-w-0 flex-1 border-r-0`} />
          <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"} className="min-h-11 min-w-12 border-2 border-light-primary bg-white text-light-primary dark:bg-[#111C35] dark:text-white">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{showPassword ? "visibility_off" : "visibility"}</span>
          </button>
        </div>
      </div>
      <div>
        <label htmlFor="register-confirm-password" className="mb-1 block font-label text-[12px] font-bold">Konfirmasi password</label>
        <input id="register-confirm-password" required type={showPassword ? "text" : "password"} minLength={8} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={fieldClass} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="register-store" className="mb-1 block font-label text-[12px] font-bold">Nama toko</label>
        <input id="register-store" required minLength={2} maxLength={100} autoComplete="organization" value={storeName} onChange={(e) => setStoreName(e.target.value)} className={fieldClass} />
      </div>
      <div>
        <label htmlFor="register-province" className="mb-1 block font-label text-[12px] font-bold">Provinsi</label>
        <select id="register-province" required value={province} onChange={(e) => changeProvince(e.target.value)} className={fieldClass}>
          {PROVINCE_NAMES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="register-county" className="mb-1 block font-label text-[12px] font-bold">Kabupaten / kota</label>
        <select id="register-county" required value={county} onChange={(e) => setCounty(e.target.value)} className={fieldClass}>
          {counties.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="sm:col-span-2 border-2 border-red-700 bg-red-50 p-3 text-[12px] font-bold text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      <button type="submit" disabled={loading} className="sm:col-span-2 min-h-12 border-2 border-light-primary bg-[#FACC15] px-4 font-headline text-[14px] font-extrabold text-[#09111F] pixel-shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:cursor-wait disabled:opacity-70">
        {loading ? "Membuat toko..." : "Daftar sebagai Pemilik Toko"}
      </button>
      <p className="sm:col-span-2 text-center font-body text-[12px] text-[var(--text-secondary)]">
        Sudah punya akun?{" "}
        <Link href="/login" className="font-bold text-light-primary underline underline-offset-2 dark:text-[#FACC15]">Masuk</Link>
      </p>
    </form>
  );
}
