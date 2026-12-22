import { EmployeeManagement } from "@/components/settings/EmployeeManagement";

export default function EmployeeManagementPage() {
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="font-headline text-[28px] font-extrabold tracking-tight text-light-primary sm:text-[30px]">
          Kelola Karyawan
        </h1>
        <p className="mt-1 font-body text-[13px] text-[var(--text-secondary)]">
          Tambah akun, reset password, nonaktifkan, atau hapus karyawan toko.
        </p>
      </header>
      <EmployeeManagement />
    </div>
  );
}
