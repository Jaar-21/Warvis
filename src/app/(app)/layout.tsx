import { WarvisProvider } from "@/components/WarvisProvider";
import { AppShell } from "@/components/AppShell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WarvisProvider>
      <AppShell>{children}</AppShell>
    </WarvisProvider>
  );
}
