import "@fontsource/noto-sans-myanmar/myanmar-400.css";
import "@fontsource/noto-sans-myanmar/myanmar-500.css";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { knowledgeAccess, knowledgeStore } from "@/lib/knowledge/store";
import { agents, categories, pageSize, targetKey } from "@/lib/knowledge/types";
import { AddKnowledge, DeleteKnowledge, TargetOptions } from "./entry-actions";

export const dynamic = "force-dynamic";

export default async function KnowledgePage({ searchParams }: {
  searchParams: Promise<{ q?: string; target?: string; page?: string }>;
}) {
  const access = await knowledgeAccess();
  if ("status" in access) {
    if (access.status === 401) redirect("/sales/sign-in");
    if (access.status === 403) forbidden();
    return <div className="space-y-3">
      <PageHeader title="Knowledge Base" />
      <p role="status">Knowledge Base connection is unavailable.</p>
    </div>;
  }

  const params = await searchParams;
  const requested = targetKey(params.target);
  const target = requested === "hr" ? undefined : requested;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const page = typeof params.page === "string" && /^\d{1,5}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  const offset = (page - 1) * pageSize;
  const result = await knowledgeStore(access).list({ q, category: target && categories[target], offset }).catch(() => null);
  function pageLink(number: number) {
    const query = new URLSearchParams({ page: String(number) });
    if (target) query.set("target", target);
    if (q) query.set("q", q);
    return "/sales/knowledge?" + query;
  }

  return <>
    <PageHeader title="Knowledge Base" description="Manage the reference text used by the HR agents.">
      <Badge variant="outline">{access.mode === "preview" ? "Test data" : "Supabase · HR KB"}</Badge>
    </PageHeader>
    <AddKnowledge key={JSON.stringify([q, target, page])} resetFilters={Boolean(q || target || page > 1)} />
    <section aria-label="Knowledge entries" className="knowledge-typography space-y-3 rounded-lg border bg-card p-4">
      <form className="flex flex-wrap items-end gap-2" action="/sales/knowledge">
        <label className="grid min-w-48 flex-1 gap-1.5 text-sm">
          Search by title
          <Input name="q" type="search" defaultValue={q} maxLength={100} />
        </label>
        <div className="grid gap-1.5 text-sm">
          <label htmlFor="knowledge-search-agent">Agent category</label>
          <select id="knowledge-search-agent" name="target" defaultValue={target ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">All categories</option>
            <TargetOptions artifactsOnly />
          </select>
        </div>
        <Button type="submit" variant="outline">Search</Button>
        {(q || target) && <Button variant="ghost" asChild><Link href="/sales/knowledge">Clear</Link></Button>}
      </form>

      {!result && <p role="status" className="text-sm text-destructive">Could not load knowledge entries. Try reloading the page.</p>}
      {result?.entries.length === 0 && <p className="py-5 text-sm text-muted-foreground">No knowledge entries found.</p>}
      <div className="divide-y">
        {result?.entries.map(entry => {
          const target = (Object.keys(categories) as Array<keyof typeof categories>).find(key => categories[key] === entry.category);
          const lang = entry.language === "my" ? "my" : undefined;
          return <details key={entry.id} className="group">
            <summary className="flex cursor-pointer flex-wrap items-center gap-2 rounded-md px-1 py-3 text-sm">
              <span aria-hidden className="text-muted-foreground group-open:rotate-90">›</span>
              <span lang={lang} className="min-w-0 flex-1 break-words font-medium leading-relaxed">{entry.title}</span>
              {(target || entry.category) && <Badge variant="secondary">{target ? agents[target] : entry.category}</Badge>}
              {entry.language && <span className="text-xs uppercase text-muted-foreground">{entry.language}</span>}
            </summary>
            <div className="space-y-3 px-4 pb-3">
              <p lang={lang} className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-3 text-sm leading-relaxed">{entry.text}</p>
              {entry.answer && <div className="space-y-1">
                <h3 className="text-sm font-medium">Answer</h3>
                <p lang={lang} className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-3 text-sm leading-relaxed">{entry.answer}</p>
              </div>}
              <DeleteKnowledge id={entry.id} title={entry.title} previousPage={page > 1 && result.entries.length === 1 ? pageLink(page - 1) : undefined} />
            </div>
          </details>;
        })}
      </div>
      {(page > 1 || result?.more) && <nav aria-label="Knowledge pages" className="flex items-center gap-2">
        {page > 1 && <Button variant="outline" asChild><Link href={pageLink(page - 1)}>Previous</Link></Button>}
        <span className="text-sm text-muted-foreground">Page {page}</span>
        {result?.more && <Button variant="outline" asChild><Link href={pageLink(page + 1)}>Next</Link></Button>}
      </nav>}
    </section>
  </>;
}
