"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, isConfigured } from "@/lib/supabase/client";
import { LogoMark } from "@/components/Logo";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const sb = supabase();
    if (mode === "in") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else {
        router.replace("/notes");
        router.refresh();
      }
    } else {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) setError(error.message);
      else if (data.session) {
        router.replace("/notes");
        router.refresh();
      } else setInfo("Check your email to confirm your account, then sign in.");
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <div className="mb-3 flex justify-center"><LogoMark size={64} /></div>
        <h1 className="text-4xl font-black tracking-tight">Daily<span className="text-brand">go</span></h1>
        <p className="mt-1 text-muted">Your colorful notes and daily planner.</p>
      </div>

      {!isConfigured && (
        <p role="alert" className="mb-4 rounded-xl border border-danger p-3 text-sm text-danger">
          Supabase isn&apos;t configured. Copy <code>.env.example</code> to <code>.env.local</code> and fill in the Supabase keys.
        </p>
      )}

      <form onSubmit={submit} className="space-y-4 rounded-[28px] border border-line bg-card p-6">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            minLength={6}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {info && <p role="status" className="text-sm text-ok">{info}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !isConfigured}>
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
        <button type="button" className="w-full text-sm text-muted underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
        </button>
      </form>
    </main>
  );
}
