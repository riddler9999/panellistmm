import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";
import { IconArrowLeft, IconArrowRight, IconMessages, IconReceipt, IconShoppingBag, IconUserCheck } from "@tabler/icons-react";
import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getOrders, type Order, type Status } from "@/lib/sales/preview";
import { salesSession } from "@/lib/sales/session";
import { WorkflowButton } from "./workflow-button";

const sections = {
  chat: { title: "Chat", description: "Find customer conversations and follow them through to an order.", icon: IconMessages },
  orders: { title: "Orders", description: "Find an order and check its payment and account status.", icon: IconShoppingBag },
  payments: { title: "Payments", description: "Match transfer slips to orders and check payment review outcomes.", icon: IconReceipt },
  activation: { title: "Account Activation", description: "Track requests and check whether an account is ready.", icon: IconUserCheck },
} as const;

type Section = keyof typeof sections;
const statuses: Record<Status, string> = {
  waiting: "Not requested", review: "Needs review", confirmed: "Payment confirmed",
  requested: "Awaiting confirmation", ready: "Account ready", failed: "Review failed", missing: "Awaiting transfer",
};

function StatusBadge({ value }: { value: Status }) {
  const color = value === "ready" || value === "confirmed"
    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
    : value === "review" || value === "requested"
      ? "border-amber-600/25 bg-amber-600/10 text-amber-900 dark:text-amber-300"
      : value === "failed" ? "border-red-600/25 bg-red-600/10 text-red-800 dark:text-red-300"
        : "text-muted-foreground";
  return <Badge className={color} variant="outline">{statuses[value]}</Badge>;
}

function overall(order: Order) {
  return order.activation !== "waiting" ? order.activation : order.payment;
}

function amount(order: Order) {
  return `${order.amount.toLocaleString("en-US")} MMK`;
}

export default async function SalesPage({ params, searchParams }: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{ q?: string | string[]; scenario?: string | string[] }>;
}) {
  const session = await salesSession();
  if (!session) redirect("/sales/sign-in");
  if (session.role !== "agent") forbidden();
  const [segment, id, extra] = (await params).section ?? [];
  if (extra || (segment && !Object.hasOwn(sections, segment))) notFound();
  const section = segment as Section | undefined;
  const search = await searchParams;
  const query = typeof search.q === "string" ? search.q.trim().slice(0, 100) : "";
  const empty = search.scenario === "empty";
  const orders = getOrders(session.id, empty ? "empty" : "sample");
  const current = id ? orders.find(order => order.id === id) : undefined;
  if (id && !current) notFound();
  const base = section ? `/sales/${section}` : "/sales";
  const searchQuery = new URLSearchParams();
  if (query) searchQuery.set("q", query);
  if (empty) searchQuery.set("scenario", "empty");
  const suffix = searchQuery.size ? `?${searchQuery}` : "";
  const filtered = orders.filter(order => [order.customer, order.handle, order.id, order.product]
    .some(value => value.toLowerCase().includes(query.toLowerCase())));
  const heading = section ? sections[section] : {
    title: "Sales overview", description: "Review transfers, follow up on orders, and track account activation.",
  };

  return (
    <TooltipProvider delayDuration={0}>
      <SidebarProvider defaultOpen>
        <AppSidebar sales />
        <SidebarInset className="min-w-0 bg-muted/30">
          <AppHeader sales />
          <main className="mx-auto w-full max-w-[1440px] min-w-0 space-y-6 px-4 py-6 sm:px-8 sm:py-8">
            <PageHeader title={heading.title} description={heading.description}>
              <Button asChild variant="outline">
                <Link href={empty ? base : `${base}?scenario=empty`}>{empty ? "Show sample data" : "Show empty workspace"}</Link>
              </Button>
            </PageHeader>
            {!section ? <Overview orders={orders} /> : (
              <div className={section === "chat" ? "grid min-w-0 gap-5 lg:grid-cols-[minmax(250px,1fr)_minmax(0,2fr)]" : "space-y-5"}>
                <Card className={current ? (section === "chat" ? "hidden lg:block" : "hidden") : ""}>
                  <CardHeader>
                    <CardTitle>{section === "chat" ? "Conversations" : heading.title}</CardTitle>
                    <form action={base} className="mt-2 flex flex-wrap gap-2">
                      <Input aria-label="Search customers" name="q" defaultValue={query} placeholder="Customer, handle or order ID" className="min-w-32 flex-1" />
                      {empty && <input type="hidden" name="scenario" value="empty" />}
                      <Button variant="outline" type="submit">Search</Button>
                      {query && <Button variant="ghost" asChild><Link href={base + (empty ? "?scenario=empty" : "")}>Clear</Link></Button>}
                    </form>
                  </CardHeader>
                  <CardContent>
                    {filtered.length === 0 ? <Empty search={!!query} /> : section === "chat" ? (
                      <div className="divide-y">
                        {filtered.map(order => (
                          <Link key={order.id} href={`${base}/${order.id}${suffix}`}
                            aria-current={current?.id === order.id ? "page" : undefined}
                            className="flex min-w-0 items-start gap-3 rounded-md px-2 py-3 hover:bg-muted aria-[current=page]:bg-emerald-600/10">
                            <Initials name={order.customer} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{order.customer}</p>
                              <p className="truncate text-xs text-muted-foreground">{order.messages.at(-1)?.text}</p>
                              <span className="text-xs text-muted-foreground">{order.time}</span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    ) : <OrderTable orders={filtered} section={section} suffix={suffix} />}
                  </CardContent>
                </Card>
                {current ? <Detail order={current} section={section} back={base + suffix} /> :
                  section === "chat" && filtered.length > 0 && (
                    <Card className="hidden min-h-64 place-items-center lg:grid">
                      <p className="text-sm text-muted-foreground">Select a conversation to see its messages.</p>
                    </Card>
                  )}
              </div>
            )}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}

function Initials({ name }: { name: string }) {
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-600/10 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
    {name.split(" ").slice(0, 2).map(part => part[0]).join("")}
  </span>;
}

function Empty({ search }: { search: boolean }) {
  return <div className="rounded-lg border border-dashed p-8 text-center">
    <p className="font-medium">{search ? "No matching customers" : "No sales records"}</p>
    <p className="mt-1 text-sm text-muted-foreground">{search ? "Try a different name, handle, or order ID." : "Orders and conversations will appear here when available."}</p>
  </div>;
}

function Overview({ orders }: { orders: Order[] }) {
  const readyCount = orders.filter(order => order.activation === "ready").length;
  const cards = [
    { title: "Transfers to review", value: orders.filter(order => ["review", "failed"].includes(order.payment)).length, link: "payments", hint: "Includes failed reviews", icon: IconReceipt, color: "bg-amber-600/10 text-amber-800 dark:text-amber-300" },
    { title: "Open orders", value: orders.filter(order => order.activation !== "ready").length, link: "orders", hint: "Account setup still open", icon: IconShoppingBag, color: "bg-blue-600/10 text-blue-800 dark:text-blue-300" },
    { title: "Activation pending", value: orders.filter(order => order.activation === "requested").length, link: "activation", hint: `${readyCount} ${readyCount === 1 ? "account" : "accounts"} ready`, icon: IconUserCheck, color: "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300" },
  ];
  return <>
    <div className="grid gap-4 md:grid-cols-3">
      {cards.map(({ title, value, link, hint, icon: Icon, color }) => (
        <Link key={link} href={`/sales/${link}${orders.length ? "" : "?scenario=empty"}`} className="group rounded-xl focus-visible:outline-2">
          <Card className="h-full gap-3 transition-colors group-hover:border-emerald-700/50">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm">{title}</CardTitle>
              <span className={`rounded-lg p-2 ${color}`}><Icon size={18} aria-hidden /></span>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold tabular-nums">{value}</p>
              <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Recent orders</CardTitle>
          <CardDescription>Latest payment and account status</CardDescription>
        </div>
        <Button asChild variant="outline"><Link href={`/sales/orders${orders.length ? "" : "?scenario=empty"}`}>View orders <IconArrowRight /></Link></Button>
      </CardHeader>
      <CardContent>{orders.length ? <OrderTable orders={orders} section="orders" suffix="" /> : <Empty search={false} />}</CardContent>
    </Card>
  </>;
}

function OrderTable({ orders, section, suffix }: { orders: Order[]; section: Exclude<Section, "chat">; suffix: string }) {
  const state = (order: Order) => section === "payments" ? order.payment : section === "activation" ? order.activation : overall(order);
  return <>
    <ul className="divide-y sm:hidden">
      {orders.map(order => (
        <li key={order.id}>
          <Link href={`/sales/${section}/${order.id}${suffix}`} className="block rounded-md py-3 hover:bg-muted">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{order.customer}</span>
              <StatusBadge value={state(order)} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{order.id} · {order.product} · {amount(order)}</p>
          </Link>
        </li>
      ))}
    </ul>
    <div className="hidden sm:block">
      <Table>
        <TableHeader><TableRow>
          <TableHead>Order</TableHead><TableHead>Customer</TableHead><TableHead>Product</TableHead>
          <TableHead>Amount</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Open order</span></TableHead>
        </TableRow></TableHeader>
        <TableBody>{orders.map(order => (
          <TableRow key={order.id}>
            <TableCell className="font-mono text-xs">
              <Link href={`/sales/${section}/${order.id}${suffix}`} className="font-semibold text-emerald-800 underline-offset-4 hover:underline dark:text-emerald-300">{order.id}</Link>
            </TableCell>
            <TableCell><div className="flex items-center gap-2"><Initials name={order.customer} />{order.customer}</div></TableCell>
            <TableCell>{order.product}</TableCell><TableCell className="tabular-nums">{amount(order)}</TableCell>
            <TableCell><StatusBadge value={state(order)} /></TableCell>
            <TableCell className="text-right"><Link href={`/sales/${section}/${order.id}${suffix}`} className="inline-flex rounded p-2 hover:bg-muted" aria-label={`Open ${order.id}`}><IconArrowRight size={16} /></Link></TableCell>
          </TableRow>
        ))}</TableBody>
      </Table>
    </div>
  </>;
}

function Detail({ order, section, back }: { order: Order; section: Section; back: string }) {
  return <Card className="min-w-0">
    <CardHeader>
      <Button asChild className="mb-2 w-fit" variant="ghost"><Link href={back}><IconArrowLeft /> Back to {section === "activation" ? "requests" : section === "chat" ? "conversations" : section}</Link></Button>
      <div className="flex flex-wrap items-center gap-3">
        <Initials name={order.customer} />
        <div><CardTitle className="text-lg">{order.customer}</CardTitle><CardDescription>{order.handle} · {order.id}</CardDescription></div>
      </div>
    </CardHeader>
    <CardContent className="space-y-5">
      {section === "chat" && <ol className="space-y-3 border-y py-5">
        {order.messages.map((message, index) => (
          <li key={index} className={message.from === "Sale Agent" ? "ml-auto max-w-[90%] sm:max-w-[75%]" : "mr-auto max-w-[90%] sm:max-w-[75%]"}>
            <p className="mb-1 text-xs text-muted-foreground">{message.from} · {message.time}</p>
            <p className={`rounded-xl px-3 py-2 text-sm ${message.from === "Sale Agent" ? "bg-emerald-600/10" : "bg-muted"}`}>{message.text}</p>
          </li>
        ))}
      </ol>}
      <dl className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Product</dt><dd className="mt-1 text-sm font-medium">{order.product}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Order total</dt><dd className="mt-1 text-sm font-medium tabular-nums">{amount(order)}</dd></div>
        <div><dt className="mb-1 text-xs text-muted-foreground">Payment</dt><dd><StatusBadge value={order.payment} /></dd></div>
        <div><dt className="mb-1 text-xs text-muted-foreground">Account activation</dt><dd><StatusBadge value={order.activation} /></dd></div>
      </dl>
      {section === "payments" && (
        <div className="space-y-3">
          <h2 className="font-semibold">Transfer slip</h2>
          {order.slip ? (
            <div className="overflow-hidden rounded-lg border">
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3"><IconReceipt size={20} aria-hidden /><span className="font-mono text-xs">{order.slip}</span></div>
                <Button asChild variant="outline"><a href={`/api/sales/slip/${order.id}`} target="_blank" rel="noreferrer">Open test slip</a></Button>
              </div>
              <iframe
                src={`/api/sales/slip/${order.id}#toolbar=0`}
                title={`Test transfer slip for ${order.id}`}
                className="hidden h-72 w-full border-t md:block"
                loading="lazy"
              />
            </div>
          ) : <p className="text-sm text-muted-foreground">No transfer slip received.</p>}
          {order.payment === "review" && <WorkflowButton operation="review" id={order.id} />}
          {order.payment === "missing" && <WorkflowButton operation="mmqr" id={order.id} />}
          {order.payment === "failed" && <p role="status" className="text-sm text-destructive">The test workflow failed. Payment is still unconfirmed.</p>}
        </div>
      )}
      {section === "activation" && (
        <div className="space-y-3">
          <h2 className="font-semibold">Activation request</h2>
          {order.activation === "requested" && <p className="text-sm text-muted-foreground">Request {order.id}-ACT is awaiting account team confirmation.</p>}
          {order.activation === "ready" && <p className="text-sm text-muted-foreground">Request {order.id}-ACT was confirmed in the fixture.</p>}
          {order.activation === "waiting" && (order.payment === "confirmed"
            ? <WorkflowButton operation="activate" id={order.id} />
            : <p className="text-sm text-muted-foreground">Payment confirmation is required before requesting activation.</p>)}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(sections) as Section[]).filter(key => key !== section).map(key => (
          <Button key={key} variant="outline" asChild><Link href={`/sales/${key}/${order.id}`}>{key === "orders" ? "View order" : key === "chat" ? "View chat" : key === "payments" ? "View payment" : "View activation"} <IconArrowRight /></Link></Button>
        ))}
      </div>
    </CardContent>
  </Card>;
}
