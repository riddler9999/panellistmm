import { ImageResponse } from "next/og";
import type { Order } from "./preview";

export function slipScreenshot(order: Order, headers: HeadersInit) {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 48,
      color: "#12342a", background: "#f2faf6", fontSize: 24, gap: 18 }}>
      <div style={{ display: "flex", fontSize: 16 }}>PANELLIST · SYNTHETIC TRANSFER</div>
      <div style={{ display: "flex", fontSize: 44 }}>{order.amount.toLocaleString("en-US")} MMK</div>
      <div style={{ display: "flex" }}>{order.customer} · {order.id}</div>
      <div style={{ display: "flex", fontSize: 18 }}>Reference {order.slip}</div>
    </div>,
    { width: 640, height: 320, headers },
  );
}
