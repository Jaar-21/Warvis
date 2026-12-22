import { requirePageRole } from "@/lib/auth";

export default async function OwnerSettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
