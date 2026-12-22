import { requirePageRole } from "@/lib/auth";

export default async function EmployeeManagementLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
