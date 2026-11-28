import { NextResponse, type NextRequest } from "next/server";
import { listInvoices } from "@/lib/data";

export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const result = await listInvoices({
    q: params.get("q") ?? undefined,
    status: params.get("status") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
    page: 1,
    pageSize: 5000,
    sort: "date",
  });

  const header = [
    "Invoice number",
    "Invoice date",
    "Due date",
    "Customer",
    "Customer ID",
    "Taxable amount",
    "Tax amount",
    "Freight",
    "Total",
    "Received",
    "Returns",
    "Outstanding",
    "Status",
    "Source ID",
  ];

  const lines = [header.join(",")];
  for (const invoice of result.items) {
    lines.push(
      [
        invoice.invoiceNumber,
        invoice.invoiceDate,
        invoice.dueDate ?? "",
        invoice.customerName,
        invoice.customerId,
        invoice.taxableAmount.toFixed(2),
        invoice.taxAmount.toFixed(2),
        invoice.freightAmount.toFixed(2),
        invoice.totalAmount.toFixed(2),
        invoice.receivedAmount.toFixed(2),
        invoice.returnAmount.toFixed(2),
        invoice.outstandingAmount.toFixed(2),
        invoice.paymentStatus,
        invoice.sourceId,
      ]
        .map(csvCell)
        .join(","),
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-invoices-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
