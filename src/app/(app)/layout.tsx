import { WarvisProvider } from "@/components/WarvisProvider";
import { AppShell } from "@/components/AppShell";
import { requirePageRole } from "@/lib/auth";
import { loadBootstrapData } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const currentUser = await requirePageRole(["owner", "employee"]);
  let initialData = null;
  try {
    initialData = await loadBootstrapData(
      currentUser.storeId,
      currentUser.role === "owner"
    );
  } catch (err) {
    console.error("AppLayout initial bootstrap error:", err);
  }
  return (
    <WarvisProvider
      key={currentUser.id}
      currentUser={currentUser}
      initialData={initialData}
    >
      <AppShell currentUser={currentUser}>{children}</AppShell>
    </WarvisProvider>
  );
}
