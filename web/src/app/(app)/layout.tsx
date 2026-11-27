import { AppShell } from "@/components/app-shell";
import { getSessionUser, demoMode } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  return (
    <AppShell user={user} demo={demoMode()}>
      {children}
    </AppShell>
  );
}
