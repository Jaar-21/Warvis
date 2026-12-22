import { requirePageRole } from "@/lib/auth";

export default async function OwnerAssistantLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
