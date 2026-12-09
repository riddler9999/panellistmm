"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Operation } from "@/lib/sales/preview";

const labels = {
  review: "Run test payment review",
  activate: "Request test activation",
  mmqr: "Simulate MMQR send",
};

const outcomes: Record<string, string> = {
  payment_confirmed: "The test workflow confirmed the payment.",
  account_pending: "Test activation requested. Waiting for account confirmation.",
  mmqr_previewed: "MMQR send simulated.",
  workflow_failed: "The test workflow failed. Payment is still unconfirmed.",
};

export function WorkflowButton({ operation, id }: { operation: Operation; id: string }) {
  const busy = useRef(false);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [feedback, setFeedback] = useState("");

  async function submit() {
    if (busy.current || completed) return;
    busy.current = true;
    setPending(true);
    try {
      const response = await fetch(`/api/sales/${operation}/${id}`, { method: "POST" });
      const result = await response.json();
      setFeedback(outcomes[result.status] ?? result.error ?? "Workflow unavailable.");
      if (result.status) {
        setCompleted(true);
        router.refresh();
      }
    } catch {
      setFeedback("Could not fetch a workflow result. Try again.");
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  return (
    <div className="space-y-2">
      <Button onClick={submit} disabled={pending || completed} className="bg-emerald-800 text-white hover:bg-emerald-900">
        {pending ? "Submitting…" : labels[operation]}
      </Button>
      <p className="text-sm text-muted-foreground empty:hidden" role="status">{feedback}</p>
    </div>
  );
}
