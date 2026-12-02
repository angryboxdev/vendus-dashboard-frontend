import jsPDF from "jspdf";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { vatBreakdown } from "../../domain/services/invoice-sheet.ts";

/**
 * PDF de demonstração (A4) para as faturas fictícias do protótipo: assim o visualizador mostra
 * sempre um PDF verdadeiro, como mostrará os documentos reais. Todos os dados são inventados.
 */
export function simulatedInvoicePdf(invoice: FinanceInvoice): Blob {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const eur = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
  const dmy = (ymd: string | null) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : "—");
  const L = 18;
  const R = 192;

  // Emitente
  doc.setFont("helvetica", "bold").setFontSize(15).text(invoice.supplier.name || "Fornecedor", L, 24);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90);
  doc.text(["Rua de Exemplo, 123 · 4000-000 Porto", `NIF ${invoice.supplier.nif ?? "—"} · Capital social 5 000 €`], L, 30);

  // QR (ilustrativo)
  doc.setFillColor(30, 30, 30);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if ((r * 7 + c * 3 + r * c) % 3 === 0 || (r < 3 && c < 3) || (r < 3 && c > 5) || (r > 5 && c < 3)) doc.rect(R - 27 + c * 3, 16 + r * 3, 3, 3, "F");

  // Documento
  doc.setTextColor(20).setFont("helvetica", "bold").setFontSize(13);
  doc.text(`${invoice.documentType === "credit_note" ? "Nota de crédito" : "Fatura"} ${invoice.number || ""}`, L, 54);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(60);
  doc.text([`Data: ${dmy(invoice.issueDate)}`, `Vencimento: ${dmy(invoice.dueDate)}`, `ATCUD: EXEMPLO-${invoice.id.slice(-6).toUpperCase()}`], L, 61);
  doc.text(["Cliente: Empresa Exemplo, Lda", "NIF 500000000", "Original"], 120, 61);

  // Linhas
  const lines = invoice.lines.length > 0 ? invoice.lines : [{ id: "x", description: "Fornecimento", quantity: 1, unitCents: invoice.totalCents, vatRate: 23, totalCents: invoice.totalCents, categoryId: null }];
  let y = 82;
  doc.setDrawColor(200).setLineWidth(0.3).line(L, y - 5, R, y - 5);
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(80);
  doc.text("Descrição", L, y);
  doc.text("Qtd.", 120, y, { align: "right" });
  doc.text("IVA", 140, y, { align: "right" });
  doc.text("Total c/ IVA", R, y, { align: "right" });
  doc.line(L, y + 2, R, y + 2);
  doc.setFont("helvetica", "normal").setTextColor(20);
  for (const l of lines) {
    y += 8;
    if (y > 250) {
      doc.addPage();
      y = 24;
    }
    doc.text(doc.splitTextToSize(l.description || "—", 92) as string[], L, y);
    doc.text(String(l.quantity), 120, y, { align: "right" });
    doc.text(`${l.vatRate}%`, 140, y, { align: "right" });
    doc.text(eur(l.totalCents), R, y, { align: "right" });
  }

  // Quadro de IVA + totais
  y += 14;
  doc.line(L, y - 6, R, y - 6);
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(80).text("Taxa", L, y).text("Base", 70, y, { align: "right" }).text("IVA", 100, y, { align: "right" });
  doc.setFont("helvetica", "normal").setTextColor(20);
  for (const v of vatBreakdown(invoice)) {
    y += 6;
    doc.text(v.rate === null ? "—" : `${v.rate}%`, L, y).text(eur(v.baseCents), 70, y, { align: "right" }).text(eur(v.vatCents), 100, y, { align: "right" });
  }
  doc.setFontSize(10).text(`Total IVA  ${eur(invoice.vatCents)}`, R, y - 6, { align: "right" });
  doc.setFont("helvetica", "bold").setFontSize(13).text(`TOTAL  ${eur(invoice.totalCents)}`, R, y + 2, { align: "right" });

  doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(140);
  doc.text("Documento FICTÍCIO gerado para demonstração do protótipo — sem validade fiscal.", L, 285);
  return doc.output("blob");
}
