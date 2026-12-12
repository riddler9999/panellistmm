type OrderStatus = {
  payment_status: "waiting" | "review" | "approved" | "rejected";
  activation_status: "waiting" | "requested" | "ready";
  customer_email: string | null;
  slip_ref: string | null;
};
const paymentLabels = { waiting: "Awaiting transfer", review: "Needs review", approved: "Approved", rejected: "Rejected" };
const activationLabels = { waiting: "Waiting for customer email", requested: "Account requested", ready: "Account ready" };
export function paymentLabel(order: OrderStatus): string {
  if (order.payment_status === "waiting" && order.slip_ref && !order.customer_email) return "Waiting for customer email";
  return paymentLabels[order.payment_status];
}
export function activationLabel(order: OrderStatus): string | null {
  if (order.payment_status !== "approved") return null;
  if (order.activation_status === "waiting" && order.customer_email) return "Awaiting activation";
  return activationLabels[order.activation_status];
}
