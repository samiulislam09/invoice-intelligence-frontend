"use client";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Problem } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { send } from "@/lib/api";

/** Only pages of this site: "//elsewhere.com" and the like lead to the start page. */
function destination(next?: string) {
  if (!next) return "/";
  const url = new URL(next, location.origin);
  return url.origin === location.origin ? url.pathname + url.search : "/";
}

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const signup = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await send("POST", `/auth/${mode}`, { email, password });
      location.assign(destination(next)); // a full load, so nothing of an earlier account stays in memory
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  const other = `${signup ? "/login" : "/signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="mx-auto max-w-sm pt-6 sm:pt-14">
      <h1 className="text-center text-2xl font-semibold tracking-tight">{signup ? "Create your account" : "Log in"}</h1>
      <p className="mt-2 mb-6 text-center text-muted-foreground">{signup ? "Your documents are only visible to you." : "Continue with your documents."}</p>
      <Card className="px-6 py-6">
        <form method="post" onSubmit={submit} className="space-y-4">
          {error != null && <Problem error={error} />}
          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required autoFocus maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input id="password" name="password" type={visible ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} required
                minLength={signup ? 8 : undefined} maxLength={128} className="pr-10" aria-describedby={signup ? "password-hint" : undefined}
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
                {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
            {signup && <p id="password-hint" className="text-xs text-muted-foreground">At least 8 characters. A few words together are easy to remember.</p>}
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy && <LoaderCircle className="animate-spin" />}{signup ? "Sign up" : "Log in"}</Button>
        </form>
      </Card>
      <p className="mt-5 text-center text-sm text-muted-foreground">
        {signup ? "Already have an account?" : "New here?"}{" "}
        <Link href={other} className="font-medium text-primary underline-offset-4 hover:underline">{signup ? "Log in" : "Create an account"}</Link>
      </p>
    </div>
  );
}
