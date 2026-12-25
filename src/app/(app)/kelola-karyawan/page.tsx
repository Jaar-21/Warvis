import { EmployeeManagement } from "@/components/settings/EmployeeManagement";
import { PageHeader } from "@/components/ui";

export default function EmployeeManagementPage() {
  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader title="Kelola Karyawan" />
      <EmployeeManagement />
    </div>
  );
}
