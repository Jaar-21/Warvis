import { WarvisProvider } from "@/components/WarvisProvider";
import { AppShell } from "@/components/AppShell";
import { requirePageRole } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const currentUser = await requirePageRole(["owner", "employee"]);
  return (
    <WarvisProvider currentUser={currentUser}>
      <AppShell currentUser={currentUser}>{children}</AppShell>
    </WarvisProvider>
  );
}
