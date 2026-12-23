"use client";

import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";

interface Employee {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  active: boolean;
  createdAt: string;
}

export function EmployeeManagement() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [resetEmployee, setResetEmployee] = useState<Employee | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/employees", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal memuat karyawan.");
      setEmployees(result.employees);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal memuat karyawan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/employees", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Gagal memuat karyawan.");
        return result.employees as Employee[];
      })
      .then((list) => {
        if (active) setEmployees(list);
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : "Gagal memuat karyawan.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const closeAdd = useCallback(() => setAddOpen(false), []);
  const closeReset = useCallback(() => setResetEmployee(null), []);

  async function addEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, username, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal menambahkan karyawan.");
      setName("");
      setEmail("");
      setUsername("");
      setPassword("");
      setAddOpen(false);
      await loadEmployees();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal menambahkan karyawan.");
    } finally {
      setSaving(false);
    }
  }

  async function employeeAction(employee: Employee, action: "deactivate" | "delete") {
    const confirmed = window.confirm(
      action === "deactivate"
        ? `Nonaktifkan akun ${employee.name}? Sesi aktifnya akan dicabut.`
        : `Hapus akun ${employee.name} secara permanen?`
    );
    if (!confirmed) return;

    setError("");
    try {
      const response = await fetch(`/api/employees/${employee.id}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: action === "delete" ? undefined : { "Content-Type": "application/json" },
        body: action === "delete" ? undefined : JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Aksi karyawan gagal.");
      await loadEmployees();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Aksi karyawan gagal.");
    }
  }

  async function resetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetEmployee) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/employees/${resetEmployee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_password", password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal mereset password.");
      setPassword("");
      setResetEmployee(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Gagal mereset password.");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "min-h-11 w-full rounded-sm border-2 border-light-primary bg-white px-3 text-[12px] text-[#09111F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]";

  return (
    <section className="flex flex-col gap-3 border-2 border-light-primary bg-white p-4 pixel-shadow dark:bg-[#111C35]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-[17px] font-bold text-light-primary">Daftar Karyawan</h2>
          <p className="mt-1 font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">
            Akun karyawan hanya dapat dibuat dan dikelola oleh pemilik toko.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex min-h-11 items-center gap-1.5 border-2 border-light-primary bg-[#FACC15] px-3 font-label text-[12px] font-bold text-[#09111F] pixel-shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          <span className="material-symbols-outlined text-[18px]">person_add</span>
          Tambah Karyawan
        </button>
      </div>

      {error && <p role="alert" className="border-2 border-red-700 bg-red-50 p-2.5 text-[12px] font-bold text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      {loading ? (
        <p role="status" className="py-5 text-center font-body text-[12px]">Memuat daftar karyawan...</p>
      ) : employees.length === 0 ? (
        <p className="border-2 border-dashed border-slate-400 p-5 text-center font-body text-[12px] text-slate-600 dark:text-[#94A3B8]">
          Belum ada akun karyawan.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="bg-[#00142F] text-white">
                <th className="p-2.5 font-label text-[12px]">Nama</th>
                <th className="p-2.5 font-label text-[12px]">Email / Username</th>
                <th className="p-2.5 font-label text-[12px]">Status</th>
                <th className="p-2.5 font-label text-[12px]">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => (
                <tr key={employee.id} className="border-b border-slate-300 dark:border-slate-700">
                  <td className="p-2.5 font-label text-[12px] font-bold">{employee.name}</td>
                  <td className="p-2.5 font-body text-[12px]">
                    {employee.email || employee.username}
                    {employee.email && employee.username && <span className="block text-slate-500">{employee.username}</span>}
                  </td>
                  <td className="p-2.5">
                    <span className={`inline-flex border px-2 py-1 font-mono text-[12px] font-bold ${employee.active ? "border-green-700 bg-green-100 text-green-900" : "border-slate-500 bg-slate-100 text-slate-700"}`}>
                      {employee.active ? "AKTIF" : "NONAKTIF"}
                    </span>
                  </td>
                  <td className="p-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setResetEmployee(employee)} className="min-h-11 border-2 border-light-primary px-2 font-label text-[12px] font-bold text-light-primary hover:bg-light-secondary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary">
                        Reset Password
                      </button>
                      {employee.active && (
                        <button type="button" onClick={() => employeeAction(employee, "deactivate")} className="min-h-11 border-2 border-amber-700 px-2 font-label text-[12px] font-bold text-amber-800 dark:border-amber-400 dark:text-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600">
                          Nonaktifkan
                        </button>
                      )}
                      <button type="button" onClick={() => employeeAction(employee, "delete")} className="min-h-11 border-2 border-red-700 px-2 font-label text-[12px] font-bold text-red-800 dark:border-red-400 dark:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600">
                        Hapus
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={addOpen} onClose={closeAdd} title="Tambah Karyawan" description="Buat akun baru untuk karyawan toko ini.">
        <form onSubmit={addEmployee} className="flex flex-col gap-3">
          <label className="font-label text-[12px] font-bold">Nama<input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <label className="font-label text-[12px] font-bold">Email (opsional)<input type="email" maxLength={150} value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <label className="font-label text-[12px] font-bold">Username (opsional)<input minLength={3} maxLength={50} value={username} onChange={(e) => setUsername(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <p className="font-body text-[12px] text-slate-600">Isi email atau username, minimal salah satu.</p>
          <label className="font-label text-[12px] font-bold">Password awal (min. 8 karakter)<input required type="password" minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <button disabled={saving} className="min-h-11 border-2 border-light-primary bg-[#FACC15] font-label text-[12px] font-bold text-[#09111F] disabled:opacity-60">
            {saving ? "Menyimpan..." : "Simpan Karyawan"}
          </button>
        </form>
      </Modal>

      <Modal open={Boolean(resetEmployee)} onClose={closeReset} title="Reset Password" description={resetEmployee ? `Atur password baru untuk ${resetEmployee.name}. Sesi aktif akan dicabut.` : undefined}>
        <form onSubmit={resetPassword} className="flex flex-col gap-3">
          <label className="font-label text-[12px] font-bold">Password baru<input required type="password" minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} mt-1`} /></label>
          <button disabled={saving} className="min-h-11 border-2 border-light-primary bg-[#FACC15] font-label text-[12px] font-bold text-[#09111F] disabled:opacity-60">
            {saving ? "Menyimpan..." : "Simpan Password Baru"}
          </button>
        </form>
      </Modal>
    </section>
  );
}
