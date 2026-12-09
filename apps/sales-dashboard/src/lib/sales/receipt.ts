import type { Order } from "./preview";

export function receiptPdf(order: Order) {
  const lines = [
    "Panellist - test transfer slip",
    "Synthetic payment proof",
    `Order: ${order.id}`,
    `Customer: ${order.customer}`,
    `Amount: ${order.amount.toLocaleString("en-US")} MMK`,
    `Reference: ${order.slip}`,
  ];
  const content = "BT /F1 16 Tf 48 300 Td " +
    lines.map(line => `(${line.replace(/[()\\]/g, "\\$&")}) Tj 0 -32 Td`).join(" ") + " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 360] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  return pdf + `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${Buffer.byteLength(pdf)}\n%%EOF\n`;
}
