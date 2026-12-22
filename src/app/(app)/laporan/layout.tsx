import { requirePageRole } from "@/lib/auth";

export default async function OwnerReportsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
