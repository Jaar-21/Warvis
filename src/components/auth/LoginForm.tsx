"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const isDevelopment = process.env.NODE_ENV !== "production";

export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      setError(caught instanceof Error ? caught.message : "Login gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div>
        <label htmlFor="login-identifier" className="mb-1 block font-label text-[12px] font-bold">
          Email atau username
        </label>
        <input
          id="login-identifier"
          autoComplete="username"
          required
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          className="min-h-11 w-full border-2 border-light-primary bg-white px-3 text-[14px] text-[#09111F] outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] dark:bg-[#0B1120] dark:text-white"
        />
      </div>
      <div>
        <label htmlFor="login-password" className="mb-1 block font-label text-[12px] font-bold">
          Password
        </label>
        <div className="flex">
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="min-h-11 min-w-0 flex-1 border-2 border-r-0 border-light-primary bg-white px-3 text-[14px] text-[#09111F] outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] dark:bg-[#0B1120] dark:text-white"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="min-h-11 min-w-12 border-2 border-light-primary bg-white text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] dark:bg-[#111C35] dark:text-white"
            aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {showPassword ? "visibility_off" : "visibility"}
            </span>
          </button>
        </div>
      </div>

      {error && <p role="alert" className="border-2 border-red-700 bg-red-50 p-3 text-[12px] font-bold text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}

      <button
        type="submit"
        disabled={loading}
        className="min-h-12 border-2 border-light-primary bg-[#FACC15] px-4 font-headline text-[14px] font-extrabold text-[#09111F] pixel-shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary disabled:cursor-wait disabled:opacity-70"
      >
        {loading ? "Memeriksa..." : "Masuk"}
      </button>

      {isDevelopment && (
        // Kotak akun demo hanya untuk pengembangan dan harus dihapus saat produksi.
        <section className="border-2 border-dashed border-light-primary bg-[var(--bg-surface)] p-3">
          <h3 className="font-label text-[12px] font-bold">Akun demo (pengembangan)</h3>
          <p className="mt-1 font-body text-[12px]">Pemilik: pemilik@warvis.test / Warvis123!</p>
          <p className="font-body text-[12px]">Karyawan: karyawan@warvis.test / Warvis123!</p>
          <button
            type="button"
            onClick={() => {
              setIdentifier("pemilik@warvis.test");
              setPassword("Warvis123!");
            }}
            className="mt-2 min-h-11 border-2 border-light-primary bg-white px-3 font-label text-[12px] font-bold text-light-primary hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:bg-[#111C35] dark:text-white"
          >
            Isi otomatis
          </button>
        </section>
      )}

      <p className="text-center font-body text-[12px] text-[var(--text-secondary)]">
        Pemilik toko baru?{" "}
        <Link href="/daftar" className="font-bold text-light-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] dark:text-[#FACC15]">
          Daftar di sini
        </Link>
      </p>
    </form>
  );
}
