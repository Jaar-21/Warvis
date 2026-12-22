import { requirePageRole } from "@/lib/auth";

export default async function OwnerAiAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
