import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";

const sections = {
  chat: { title: "Chat", detail: "Live conversations are awaiting a connection to the published Sale Agent." },
  orders: { title: "Orders", detail: "The published Sale Agent has no verified live order feed for this dashboard." },
  payments: { title: "Payments", detail: "Payment records and original transfer screenshots need a verified live order connection." },
  activation: { title: "Account Activation", detail: "Live activation requests are awaiting a connection to the account handoff." },
} as const;

type CatalogueEntry = {
  title: string;
  category: string | null;
  priceMMK: number | null;
  answerMy: string | null;
  answerEn: string | null;
  accessTerm: string | null;
};

function readCatalogue() {
  const source = process.env.PANELLIST_SALES_CATALOG_SNAPSHOT;
  if (!source) return null;
  try {
    const snapshot = JSON.parse(source) as { capturedAt?: string; entries?: CatalogueEntry[] };
    const capturedAt = new Date(snapshot.capturedAt ?? "");
    if (!Number.isFinite(capturedAt.valueOf()) || !Array.isArray(snapshot.entries) ||
        snapshot.entries.some(entry => typeof entry?.title !== "string") || !snapshot.entries.length) return null;
    return { capturedAt, entries: snapshot.entries };
  } catch {
    return null;
  }
}

function Services() {
  const snapshot = readCatalogue();
  if (!snapshot) return <ConnectionStatus title="Services" detail="The Sale Agent service catalogue is unavailable." />;
  const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(snapshot.capturedAt);

  return <>
    <PageHeader title="Services" description={`Catalogue captured from the published Sale Agent on ${time} (Myanmar time).`}>
      <Badge variant="outline">Read-only snapshot</Badge>
    </PageHeader>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {snapshot.entries.map((entry, index) => (
        <Card key={`${entry.title}-${index}`} className="gap-3">
          <CardHeader className="flex flex-wrap items-start justify-between gap-2">
            <CardTitle>{entry.title}</CardTitle>
            {typeof entry.priceMMK === "number" && (
              <Badge variant="secondary">{entry.priceMMK.toLocaleString("en-US")} MMK</Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(entry.answerMy || entry.answerEn) && <p className="whitespace-pre-wrap break-words">{entry.answerMy || entry.answerEn}</p>}
            {entry.accessTerm && <p className="break-words text-muted-foreground">{entry.accessTerm}</p>}
          </CardContent>
        </Card>
      ))}
    </div>
  </>;
}

function ConnectionStatus({ title, detail }: { title: string; detail: string }) {
  return <>
    <PageHeader title={title} />
    <Card>
      <CardHeader><CardTitle>Live connection pending</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">{detail}</p></CardContent>
    </Card>
  </>;
}

export function LiveSales({ route }: { route: string[] }) {
  const [section, ...remaining] = route;
  if (remaining.length) notFound();
  if (section === "services") return <Services />;
  if (section) {
    if (!Object.hasOwn(sections, section)) notFound();
    return <ConnectionStatus {...sections[section as keyof typeof sections]} />;
  }

  const servicesAvailable = Boolean(readCatalogue());
  return <>
    <PageHeader title="Sales overview" />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Link href="/sales/services" className="rounded-xl focus-visible:outline-2">
        <Card className="h-full transition-colors hover:border-foreground/30">
          <CardHeader><CardTitle>Services</CardTitle></CardHeader>
          <CardContent><Badge variant="outline">{servicesAvailable ? "Read-only snapshot" : "Connection pending"}</Badge></CardContent>
        </Card>
      </Link>
      {Object.entries(sections).map(([path, { title }]) => (
        <Link key={path} href={`/sales/${path}`} className="rounded-xl focus-visible:outline-2">
          <Card className="h-full transition-colors hover:border-foreground/30">
            <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
            <CardContent><Badge variant="outline">Connection pending</Badge></CardContent>
          </Card>
        </Link>
      ))}
    </div>
  </>;
}
