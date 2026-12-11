"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Order, Service } from "@/lib/sales/preview";

function useMutation() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const router = useRouter();

  async function save(path: string, body?: FormData, onSuccess?: (result: { service?: Service }) => void, method: "POST" | "DELETE" = "POST") {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice("");
    try {
      const response = await fetch("/api/sales/" + path, { method, body });
      if (!response.ok) {
        setNotice((await response.json()).error ?? "Action could not be saved.");
        return;
      }
      onSuccess?.(await response.json());
      router.refresh();
    } catch {
      setNotice("Connection interrupted. Try again.");
    } finally {
      setPending(false);
      busy.current = false;
    }
  }
  return { save, pending, notice };
}

function Notice({ text }: { text: string }) {
  return <p role="status" className="text-sm text-muted-foreground empty:hidden">{text}</p>;
}

export function ReviewControls({ id, status, live = false }: { id: string; status: Order["payment"]; live?: boolean }) {
  const { save, pending, notice } = useMutation();
  const [decision, setDecision] = useState<"confirmed" | "rejected">();
  const current = decision ?? status;
  if (current === "confirmed") return <Button disabled>Approved</Button>;
  if (current === "rejected") return <Button disabled variant="outline">Rejected</Button>;
  if (current !== "review") return null;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending} onClick={() => save(`${live ? "live/operation/" : ""}approve/${id}`, undefined, () => setDecision("confirmed"))}>Approve</Button>
      <Button disabled={pending} variant="outline" onClick={() => save(`${live ? "live/operation/" : ""}reject/${id}`, undefined, () => setDecision("rejected"))}>Reject</Button>
    </div>
    <Notice text={notice} />
  </div>;
}

export function ChatControls({ id, paused, live = false }: { id: string; paused: boolean; live?: boolean }) {
  const { save, pending, notice } = useMutation();
  const [localMode, setLocalMode] = useState<boolean>();
  const [reply, setReply] = useState("");
  const draft = useRef<{ id: string; text: string } | null>(null);
  const stopped = localMode ?? paused;
  const [queued, setQueued] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = reply.trim();
    if (!text) return;
    if (draft.current?.text !== text) draft.current = { id: crypto.randomUUID(), text };
    const form = new FormData();
    form.set("message", text);
    form.set("requestId", draft.current.id);
    void save(`${live ? "live/operation/" : ""}reply/${id}`, form, () => {
      draft.current = null;
      setReply("");
      setLocalMode(true);
      setQueued(live);
    });
  }
  return <div className="space-y-3 border-t pt-4">
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium" role="status">{stopped ? "Agent paused" : "Agent active"}</span>
      <Button variant="outline" disabled={pending} onClick={() => save(`${live ? "live/operation/" : ""}${stopped ? "resume" : "pause"}/${id}`, undefined, () => setLocalMode(!stopped))}>
        {stopped ? "Resume Agent" : "Pause Agent"}
      </Button>
    </div>
    <form onSubmit={submit} className="space-y-2">
      <Textarea aria-label="Admin reply" placeholder={live ? "Write a reply…" : "Write a test reply…"} required maxLength={2000} value={reply}
        disabled={pending} onChange={event => setReply(event.target.value)} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{live ? "Replying pauses the agent for this chat." : "Replying pauses the test agent for this chat."}</span>
        <Button disabled={pending || !reply.trim()}>{live ? "Send reply" : "Send test reply"}</Button>
      </div>
    </form>
    <Notice text={notice || (queued ? "Reply queued for Telegram delivery." : "")} />
  </div>;
}

export function ActivationControls({ id, email, live = false }: { id: string; email: string; live?: boolean }) {
  const { save, pending, notice } = useMutation();
  const [complete, setComplete] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    form.reset();
    void save(`${live ? "live/operation/" : ""}done/${id}`, body, () => setComplete(true));
  }
  return <div className="space-y-3">
    <div><p className="text-xs text-muted-foreground">Customer email</p><p className="text-sm font-medium break-all">{email}</p></div>
    {complete ? <Button disabled>Done</Button> : (
      <form className="max-w-md space-y-3" onSubmit={submit}>
        <label className="grid gap-1.5 text-sm font-medium">
          {live ? "Initial password" : "Test password"}
          <Input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
        </label>
        <p className="text-xs text-muted-foreground">{live ? "Confirm after creating the account. The login details will be queued for Telegram delivery." : "Use a test password. Preview discards it after validation."}</p>
        <Button disabled={pending}>Done</Button>
      </form>
    )}
    <Notice text={notice} />
  </div>;
}

export function ServiceEditor({ entries, live = false }: { entries: Service[]; live?: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [newForm, setNewForm] = useState(0);
  const [savedEntries, setSavedEntries] = useState<Service[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [catalogueNotice, setCatalogueNotice] = useState("");
  const catalogue = [...savedEntries, ...entries.filter(entry => !savedEntries.some(saved => saved.id === entry.id))]
    .filter(entry => !deletedIds.includes(entry.id));
  const service = catalogue.find(entry => entry.id === selected);

  function updateCatalogue(entry: Service) {
    setSavedEntries(previous => [entry, ...previous.filter(item => item.id !== entry.id)]);
    if (live) {
      setSelected(previous => previous ?? entry.id);
      setCatalogueNotice("Saved to live catalogue.");
    }
  }

  function removeFromCatalogue(id: string) {
    setDeletedIds(previous => [...previous, id]);
    setSavedEntries(previous => previous.filter(entry => entry.id !== id));
    setSelected(previous => previous === id ? null : previous);
    setCatalogueNotice("Service deleted.");
  }
  return <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
    <div className="space-y-2 rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Catalogue</h2>
        <Button size="sm" variant="outline" onClick={() => {
          setCatalogueNotice(""); setSelected(null); setNewForm(version => version + 1);
        }}>Add service</Button>
      </div>
      {catalogue.length === 0 && <p className="p-2 text-sm text-muted-foreground">No services added.</p>}
      {catalogue.map(entry => <button key={entry.id} type="button" aria-pressed={entry.id === selected}
        className="flex w-full items-center justify-between gap-2 rounded-md p-2 text-left text-sm hover:bg-muted aria-pressed:bg-muted"
        onClick={() => { setCatalogueNotice(""); setSelected(entry.id); }}>
        <span className="min-w-0 break-words">{entry.name}</span>
        <span className="shrink-0 text-muted-foreground">{entry.price.toLocaleString("en-US")} MMK</span>
      </button>)}
      <Notice text={catalogueNotice} />
    </div>
    <ServiceForm key={service?.id ?? `new-${newForm}`} service={service} onSaved={updateCatalogue}
      onDeleted={removeFromCatalogue} live={live} />
  </div>;
}

function ServiceForm({ service, onSaved, onDeleted, live }: {
  service?: Service; onSaved: (entry: Service) => void; onDeleted: (id: string) => void; live: boolean;
}) {
  const { save, pending, notice } = useMutation();
  const id = useRef<string | null>(null);
  const created = useRef(false);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirming) return;
    const data = new FormData(event.currentTarget);
    id.current ??= service?.id ?? crypto.randomUUID();
    data.set("mode", service || created.current ? "edit" : "create");
    void save(`${live ? "live/" : ""}service/${id.current}`, data, (result) => {
      if (!result.service) return;
      created.current = true;
      setSaved(!live);
      onSaved(result.service);
    });
  }

  function remove() {
    if (live && service) void save(`live/service/${service.id}`, undefined, () => onDeleted(service.id), "DELETE");
  }
  return <form className="space-y-3 rounded-lg border bg-card p-4" onSubmit={submit} onChange={() => setSaved(false)}>
    <h2 className="font-medium">{service ? "Edit service" : "New service"}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm">Service name<Input name="name" required maxLength={120} defaultValue={service?.name} /></label>
      <label className="grid gap-1.5 text-sm">Price (MMK)<Input name="price" inputMode="numeric" pattern="[0-9]{1,10}" required defaultValue={service?.price} /></label>
    </div>
    <label className="grid gap-1.5 text-sm">Service description<Textarea name="description" required maxLength={2000} defaultValue={service?.description} /></label>
    <label className="grid gap-1.5 text-sm">Customer reply style<Textarea name="replyStyle" required={!live} maxLength={2000} defaultValue={service?.replyStyle}
      placeholder="Example: Explain the benefits in two short Burmese sentences." /></label>
    {confirming && service ? <div className="space-y-2 border-t pt-3">
      <p className="text-sm">Permanently delete “{service.name}” from the live catalogue?</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" disabled={pending} onClick={remove}>
          {pending ? "Deleting…" : "Confirm delete"}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Cancel</Button>
      </div>
    </div> : <div className="flex flex-wrap items-center gap-3">
      <Button disabled={pending}>Save and activate</Button>
      {live && service && <Button type="button" variant="destructive" disabled={pending}
        onClick={() => { setSaved(false); setConfirming(true); }}>Delete service</Button>}
    </div>}
    <Notice text={notice || (saved ? "Active in test catalogue" : "")} />
  </form>;
}
