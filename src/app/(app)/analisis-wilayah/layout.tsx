import { requirePageRole } from "@/lib/auth";

export default async function OwnerRegionalAnalysisLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner"]);
  return children;
}
