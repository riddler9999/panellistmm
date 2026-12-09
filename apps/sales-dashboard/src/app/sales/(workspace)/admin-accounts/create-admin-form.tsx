"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateAdminForm() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice(undefined);
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/sales/admin-accounts", { method: "POST", body: new FormData(form) });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setNotice({ error: true, text: result?.error ?? "Account creation is unavailable." });
        return;
      }
      form.reset();
      setNotice({ error: false, text: "Admin account created. The admin can now sign in with their email and password." });
    } catch {
      setNotice({ error: true, text: "Connection interrupted. Check the account before retrying." });
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  return <form onSubmit={submit} className="max-w-md space-y-4 rounded-lg border bg-card p-4">
    <label className="grid gap-1.5 text-sm font-medium">Admin email
      <Input type="email" name="email" required maxLength={254} autoComplete="off" />
    </label>
    <label className="grid gap-1.5 text-sm font-medium">Initial password
      <Input type="password" name="password" required minLength={12} maxLength={72} autoComplete="new-password" />
    </label>
    <p className="text-sm text-muted-foreground">Share the initial password securely with the new admin.</p>
    <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create admin account"}</Button>
    {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-destructive" : "text-sm"}>{notice.text}</p>}
  </form>;
}
