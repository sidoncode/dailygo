import { redirect } from "next/navigation";
import { serverSupabase } from "@/lib/supabase/server";
import { AppShell } from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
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
