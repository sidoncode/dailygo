import { redirect } from "next/navigation";
import { serverSupabase } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";
import { isDemo, DEMO_USER } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (isDemo)
    return (
      <AppShell userId={DEMO_USER.id} email={DEMO_USER.email}>
        {children}
      </AppShell>
    );
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) redirect("/login");
  const sb = await serverSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  return (
    <AppShell userId={data.user.id} email={data.user.email ?? ""}>
      {children}
    </AppShell>
  );
}
