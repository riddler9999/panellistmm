"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { agents, textLimit } from "@/lib/knowledge/types";

export function TargetOptions({ artifactsOnly = false }: { artifactsOnly?: boolean }) {
  return Object.entries(agents).filter(([value]) => !artifactsOnly || value !== "hr").map(([value, label]) => <option key={value} value={value}>{label}</option>);
}

function useKnowledgeChange() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const router = useRouter();
  async function submit(data: FormData, success: string, next?: string, afterSave?: () => void) {
    if (busy.current) return;
    setNotice("");
    busy.current = true;
    setPending(true);
    try {
      const response = await fetch("/api/sales/knowledge", { method: "POST", body: data });
      if (!response.ok) {
        setNotice((await response.json()).error ?? "Could not save the change.");
        return;
      }
      afterSave?.();
      setNotice(success);
      if (next) router.replace(next);
      router.refresh();
    } catch {
      setNotice("Connection interrupted. Reload to check whether the change was saved.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { submit, pending, notice };
}

export function AddKnowledge({ resetFilters }: { resetFilters: boolean }) {
  const { submit, pending, notice } = useKnowledgeChange();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("action", "add");
    void submit(data, "Knowledge entry added.", resetFilters ? "/sales/knowledge" : undefined, () => form.reset());
  }
  return <details className="knowledge-typography rounded-lg border bg-card p-4">
    <summary className="w-fit cursor-pointer text-sm font-semibold">Add knowledge</summary>
    <form onSubmit={save} className="mt-4 space-y-3">
      <label className="grid gap-1.5 text-sm">Title<Input name="title" required maxLength={160} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 text-sm">
          <label htmlFor="knowledge-entry-agent">Agent category</label>
          <select id="knowledge-entry-agent" name="target" required className="h-8 rounded-md border bg-background px-2"><TargetOptions /></select>
        </div>
        <div className="grid gap-1.5 text-sm">
          <label htmlFor="knowledge-entry-language">Language</label>
          <select id="knowledge-entry-language" name="language" required className="h-8 rounded-md border bg-background px-2">
            <option value="my">Myanmar</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">The HR Consultant can search across all categories.</p>
      <label className="grid gap-1.5 text-sm">Knowledge text<Textarea name="text" required maxLength={textLimit} /></label>
      <Button disabled={pending}>{pending ? "Saving…" : "Add entry"}</Button>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
    </form>
  </details>;
}

export function DeleteKnowledge({ id, title, previousPage }: { id: string; title: string; previousPage?: string }) {
  const { submit, pending, notice } = useKnowledgeChange();
  const [confirming, setConfirming] = useState(false);
  const [deleted, setDeleted] = useState(false);
  function remove() {
    const data = new FormData();
    data.set("action", "delete");
    data.set("id", id);
    data.set("confirm", id);
    void submit(data, "Knowledge entry deleted.", previousPage, () => setDeleted(true));
  }
  return <div className="space-y-2">
    {!deleted && (confirming ? <>
      <p className="text-sm">Permanently delete “{title}” from the Knowledge Base?</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} variant="destructive" onClick={remove}>{pending ? "Deleting…" : "Confirm delete"}</Button>
        <Button type="button" disabled={pending} variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
      </div>
    </> : <Button type="button" variant="outline" onClick={() => setConfirming(true)}>Delete entry</Button>)}
    <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
  </div>;
}
