import { Button } from "@/components/ui/button";

export default function SalesForbidden() {
  return <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 p-6">
    <h1 className="text-2xl font-semibold">Sales access required</h1>
    <p className="text-muted-foreground">This preview account does not have access to the sales workspace.</p>
    <form action="/api/sales/sign-out" method="post"><Button>Sign out</Button></form>
  </main>;
}
