import { requirePageRole } from "@/lib/auth";

export default async function ScannerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner", "employee"]);
  return children;
}
