import { requirePageRole } from "@/lib/auth";

export default async function LoadingPageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["owner", "employee"]);
  return children;
}
