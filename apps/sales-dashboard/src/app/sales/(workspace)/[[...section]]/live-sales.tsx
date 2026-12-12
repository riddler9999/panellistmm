import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { chatIdPattern, liveSales, saleIdPattern, type LiveOrder } from "@/lib/sales/live-store";
import { ActivationControls, ChatControls, ReviewControls, ServiceEditor } from "./admin-controls";
import { paymentLabel, activationLabel } from "./live-order-status";
import { LiveRefresh } from "./live-refresh";

const titles = { chat: "Chat", orders: "Orders", activation: "Account Activation" } as const;
type Store = ReturnType<typeof liveSales>;
type OrderSection = Exclude<keyof typeof titles, "chat">;
const deliveryLabels = {
  queued: "Login details queued",
  sending: "Sending login details",
  sent: "Login details sent",
  failed: "Login details could not be delivered",
};
const formatTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" });

function Status({ text }: { text: string }) {
  return <Card><CardContent className="text-sm text-muted-foreground">{text}</CardContent></Card>;
}

function Search({ base, query }: { base: string; query: string }) {
  return <form action={base} className="flex flex-wrap gap-2">
    <Input name="q" aria-label="Search customers" placeholder="Customer name or Telegram handle"
      defaultValue={query} className="min-w-40 flex-1" />
    <Button type="submit" variant="outline">Search</Button>
    {query && <Button asChild variant="ghost"><Link href={base}>Clear</Link></Button>}
  </form>;
}

function OrderLink({ order, section }: { order: LiveOrder; section: OrderSection }) {
  const delivery = order.panellist_sale_delivery[0]?.status;
  const label = section === "activation"
    ? (delivery === "failed" ? deliveryLabels.failed : (activationLabel(order) ?? paymentLabel(order)))
    : paymentLabel(order);
  return <Link prefetch={false} href={`/sales/${section}/${order.id}`}
    className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-3 hover:bg-muted">
    <div className="min-w-0">
      <div className="break-words text-sm font-medium">{order.panellist_sale_conversations.customer_name}</div>
      <div className="text-xs text-muted-foreground">{order.product_title} · {order.amount_mmk.toLocaleString("en-US")} MMK</div>
    </div>
    <Badge variant="outline">{label}</Badge>
  </Link>;
}

async function Chats({ store, id, query }: { store: Store; id?: string; query: string }) {
  if (id) {
    if (!chatIdPattern.test(id)) notFound();
    const chat = await store.readChat(id);
    if (!chat) notFound();
    const [messages, delivery, orders] = await Promise.all([
      store.listMessages(id), store.listDelivery(id), store.listOrders("orders", "", id),
    ]);
    return <>
      <PageHeader title={chat.customer_name} description={chat.handle ? "@" + chat.handle : undefined}>
        <Button asChild variant="outline"><Link href="/sales/chat">Back to chat</Link></Button>
        <Button asChild variant="outline"><Link href={`/sales/chat/${id}`}>Refresh</Link></Button>
      </PageHeader>
      <Card>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            {messages.map(message => (
              <div key={message.id} className={message.sender === "customer" ? "mr-auto max-w-[85%]" : "ml-auto max-w-[85%]"}>
                <div className="mb-1 text-xs capitalize text-muted-foreground">{message.sender} · {formatTime.format(new Date(message.created_at))}</div>
                <p className="whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm">{message.body}</p>
              </div>
            ))}
            {delivery.map(job => (
              <div key={job.id} className="ml-auto max-w-[85%] rounded-lg border border-dashed px-3 py-2 text-sm">
                <Badge variant="outline">{job.status === "failed" ? "Delivery failed" : "Awaiting delivery"}</Badge>
                <p className="mt-1 whitespace-pre-wrap break-words">{job.body}</p>
              </div>
            ))}
          </div>
          <ChatControls id={id} paused={chat.paused} live />
        </CardContent>
      </Card>
      {orders.length > 0 && <Card>
        <CardHeader><CardTitle>Customer orders</CardTitle></CardHeader>
        <CardContent className="divide-y">{orders.map(order => <OrderLink key={order.id} order={order} section="orders" />)}</CardContent>
      </Card>}
    </>;
  }

  const chats = await store.listChats(query);
  return <>
    <PageHeader title="Chat" />
    <Search base="/sales/chat" query={query} />
    {chats.length ? <Card><CardContent className="divide-y">
      {chats.map(chat => <Link key={chat.chat_id} href={`/sales/chat/${chat.chat_id}`}
        className="flex items-center justify-between gap-2 px-2 py-3 hover:bg-muted">
        <div><div className="font-medium">{chat.customer_name}</div>{chat.handle && <div className="text-xs text-muted-foreground">@{chat.handle}</div>}</div>
        {chat.paused && <Badge variant="outline">Agent paused</Badge>}
      </Link>)}
    </CardContent></Card> : <Status text={query ? "No matching customers." : "New Telegram conversations will appear here."} />}
  </>;
}

async function Orders({ store, section, id, query }: { store: Store; section: OrderSection; id?: string; query: string }) {
  if (id) {
    if (!saleIdPattern.test(id)) notFound();
    const order = await store.readOrder(id);
    if (!order) notFound();
    const delivery = order.panellist_sale_delivery[0]?.status;
    const paid = order.payment_status === "approved" ? "confirmed" : order.payment_status;
    const activation = activationLabel(order);
    return <>
      <PageHeader title={order.panellist_sale_conversations.customer_name} description={order.product_title}>
        <LiveRefresh />
        <Button asChild variant="outline"><Link href={`/sales/${section}`} prefetch={false}>Back to {titles[section]}</Link></Button>
      </PageHeader>
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{order.amount_mmk.toLocaleString("en-US")} MMK</span>
            <Badge variant="outline">{paymentLabel(order)}</Badge>
            {activation && <Badge variant="outline">{activation}</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href={`/sales/chat/${order.chat_id}`}>View chat</Link></Button>
            {order.slip_ref && <Button asChild variant="outline">
              <a href={`/api/sales/live/slip/${order.id}`} target="_blank" rel="noreferrer">View Screenshot</a>
            </Button>}
            {order.activation_status !== "waiting" && section !== "activation" && <Button asChild variant="outline">
              <Link href={`/sales/activation/${order.id}`}>View activation</Link>
            </Button>}
          </div>
          {order.customer_email && section !== "activation" && <div>
            <p className="text-xs text-muted-foreground">Customer email</p>
            <p className="text-sm font-medium break-all">{order.customer_email}</p>
          </div>}
          <ReviewControls id={order.id} status={paid} live />
          {section === "activation" && order.activation_status === "requested" && order.customer_email && (
            <ActivationControls id={order.id} email={order.customer_email} live />
          )}
          {section === "activation" && order.activation_status === "ready" && (
            <div className="space-y-1">
              <p className="text-sm">{order.customer_email}</p>
              <p className="text-sm text-muted-foreground">{delivery ? deliveryLabels[delivery] : "Login delivery status is unavailable."}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </>;
  }

  const orders = await store.listOrders(section, query);
  return <>
    <PageHeader title={titles[section]}><LiveRefresh /></PageHeader>
    <Search base={`/sales/${section}`} query={query} />
    {orders.length ? <Card><CardContent className="divide-y">
      {orders.map(order => <OrderLink key={order.id} order={order} section={section} />)}
    </CardContent></Card> : <Status text={query ? "No matching customers." : `No ${titles[section].toLowerCase()} records yet.`} />}
  </>;
}

async function Overview({ store }: { store: Store }) {
  const [values, recentOrders, recentChats] = await Promise.all([
    store.overview(), store.listOrders("orders", "", undefined, 5), store.listChats("", 5),
  ]);
  const cards = [
    { title: "Transfers to review", href: "/sales/orders" },
    { title: "Open orders", href: "/sales/orders" },
    { title: "Activation pending", href: "/sales/activation" },
  ];
  return <>
    <PageHeader title="Sales overview"><LiveRefresh /></PageHeader>
    <div className="grid gap-3 sm:grid-cols-3">
      {cards.map((item, index) => <Link key={item.title} href={item.href} className="rounded-xl focus-visible:outline-2">
        <Card className="h-full transition-colors hover:border-foreground/30">
          <CardHeader><CardTitle>{item.title}</CardTitle></CardHeader>
          <CardContent><span className="text-2xl font-semibold">{values[index]}</span></CardContent>
        </Card>
      </Link>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Recent orders</CardTitle>
          <Button asChild size="sm" variant="outline"><Link href="/sales/orders">View all</Link></Button>
        </CardHeader>
        <CardContent className="divide-y">
          {recentOrders.length ? recentOrders.map(order => <OrderLink key={order.id} order={order} section="orders" />)
            : <p className="text-sm text-muted-foreground">No orders yet.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Recent chats</CardTitle>
          <Button asChild size="sm" variant="outline"><Link href="/sales/chat">View all</Link></Button>
        </CardHeader>
        <CardContent className="divide-y">
          {recentChats.length ? recentChats.map(chat => <Link key={chat.chat_id} href={`/sales/chat/${chat.chat_id}`}
            className="flex items-center justify-between gap-2 rounded-md px-2 py-3 hover:bg-muted">
            <span className="min-w-0 truncate text-sm font-medium">{chat.customer_name}</span>
            {chat.paused && <Badge variant="outline">Agent paused</Badge>}
          </Link>) : <p className="text-sm text-muted-foreground">No conversations yet.</p>}
        </CardContent>
      </Card>
    </div>
  </>;
}

export async function LiveSales({ route, access, query }: { route: string[]; access: { origin: string; key: string }; query: string }) {
  const [section, id, extra] = route;
  if (section === "payments" && !extra) redirect(`/sales/orders${id ? `/${id}` : ""}`);
  if (extra || (section === "services" && id) || (section && section !== "services" && !Object.hasOwn(titles, section))) notFound();
  const store = liveSales(access);

  if (section === "chat") return <Chats store={store} id={id} query={query} />;
  if (section === "services") {
    const entries = await store.listServices().catch(() => null);
    return <>
      <PageHeader title="Services" description="Manage the live catalogue read by the Panellist Sale Agent." />
      {entries ? <ServiceEditor entries={entries} live /> : <Status text="The live Sale Agent catalogue is unavailable." />}
    </>;
  }
  if (section) return <Orders store={store} section={section as OrderSection} id={id} query={query} />;
  return <Overview store={store} />;
}
