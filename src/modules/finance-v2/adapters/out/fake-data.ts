import type { Category, FinanceInvoice, InvoiceLine, Supplier } from "../../domain/entities/invoice.ts";

/**
 * Dados FICTÍCIOS do protótipo (nomes, NIF e valores inventados). Nada aqui vem da base de dados.
 */

export const FAKE_CATEGORIES: Category[] = [
  { id: "cat-mercadorias", name: "Mercadorias", group: "Custo das vendas", stockByDefault: true },
  { id: "cat-bebidas", name: "Bebidas", group: "Custo das vendas", stockByDefault: true },
  { id: "cat-embalagens", name: "Embalagens", group: "Custo das vendas", stockByDefault: true },
  { id: "cat-energia", name: "Eletricidade e gás", group: "Despesas de funcionamento", stockByDefault: false },
  { id: "cat-agua", name: "Água", group: "Despesas de funcionamento", stockByDefault: false },
  { id: "cat-telecom", name: "Comunicações", group: "Despesas de funcionamento", stockByDefault: false },
  { id: "cat-renda", name: "Renda", group: "Instalações", stockByDefault: false },
  { id: "cat-manutencao", name: "Manutenção e reparações", group: "Instalações", stockByDefault: false },
  { id: "cat-contabilidade", name: "Contabilidade", group: "Serviços externos", stockByDefault: false },
  { id: "cat-software", name: "Software e subscrições", group: "Serviços externos", stockByDefault: false },
];

export const FAKE_SUPPLIERS: Supplier[] = [
  { id: "sup-atlantico", name: "Distribuidora Atlântico, Lda", nif: "509000011" },
  { id: "sup-serra", name: "Lacticínios da Serra, S.A.", nif: "509000022" },
  { id: "sup-adega", name: "Adega Vale Verde", nif: "509000033" },
  { id: "sup-energia", name: "Energia Exemplo, S.A.", nif: "509000044" },
  { id: "sup-aguas", name: "Águas do Concelho", nif: "509000055" },
  { id: "sup-telecom", name: "Telecom Exemplo", nif: "509000066" },
  { id: "sup-embala", name: "EmbalaMais, Lda", nif: "509000077" },
  { id: "sup-contas", name: "Gabinete de Contas Ribeiro", nif: "509000088" },
  { id: "sup-imob", name: "Imobiliária Central", nif: "509000099" },
];

/** Categoria habitual de cada fornecedor (o «histórico»). */
export const SUPPLIER_HISTORY: Record<string, string> = {
  "sup-atlantico": "cat-mercadorias",
  "sup-serra": "cat-mercadorias",
  "sup-adega": "cat-bebidas",
  "sup-energia": "cat-energia",
  "sup-aguas": "cat-agua",
  "sup-telecom": "cat-telecom",
  "sup-embala": "cat-embalagens",
  "sup-contas": "cat-contabilidade",
  "sup-imob": "cat-renda",
};

const vatOf = (total: number, rate = 23) => Math.round(total - total / (1 + rate / 100));

let lineSeq = 0;
const line = (description: string, totalCents: number, categoryId: string | null, vatRate = 23): InvoiceLine => ({
  id: `line-${++lineSeq}`,
  description,
  quantity: 1,
  unitCents: totalCents,
  vatRate,
  totalCents,
  categoryId,
});

function inv(p: {
  id: string;
  supplierId: string;
  number: string;
  issueDate: string;
  dueDate: string | null;
  totalCents: number;
  reviewStatus?: FinanceInvoice["reviewStatus"];
  bankMatchedCents?: number;
  manualPayment?: FinanceInvoice["manualPayment"];
  lines?: InvoiceLine[];
  readSource?: FinanceInvoice["readSource"];
  lowConfidenceFields?: FinanceInvoice["lowConfidenceFields"];
  categoryId?: string | null;
  documentType?: FinanceInvoice["documentType"];
}): FinanceInvoice {
  const supplier = FAKE_SUPPLIERS.find((s) => s.id === p.supplierId)!;
  const categoryId = p.categoryId === undefined ? (SUPPLIER_HISTORY[p.supplierId] ?? null) : p.categoryId;
  const stock = FAKE_CATEGORIES.find((c) => c.id === categoryId)?.stockByDefault ?? false;
  return {
    id: p.id,
    documentType: p.documentType ?? "invoice",
    reviewStatus: p.reviewStatus ?? "confirmed",
    supplier: { id: supplier.id, name: supplier.name, nif: supplier.nif },
    number: p.number,
    issueDate: p.issueDate,
    dueDate: p.dueDate,
    totalCents: p.totalCents,
    vatCents: vatOf(p.totalCents),
    categoryId,
    categoryFromHistory: p.categoryId === undefined,
    lines: p.lines ?? [],
    readSource: p.readSource ?? "qr_at",
    lowConfidenceFields: p.lowConfidenceFields ?? [],
    documentName: `${p.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`,
    documentUrl: null,
    sendToStock: stock ? true : null,
    possibleDuplicateOf: null,
    bankMatchedCents: p.bankMatchedCents ?? 0,
    manualPayment: p.manualPayment ?? null,
  };
}

export function seedInvoices(): FinanceInvoice[] {
  return [
    // ── Por rever ──
    inv({ id: "inv-r1", supplierId: "sup-atlantico", number: "FT 2026A/4182", issueDate: "2026-11-28", dueDate: "2026-12-28", totalCents: 84_215, reviewStatus: "to_review",
      lines: [line("Farinha tipo 00 — 25 kg", 38_745, "cat-mercadorias", 6), line("Tomate pelado — 12 latas", 24_120, "cat-mercadorias", 6), line("Azeite virgem extra — 5 L", 21_350, "cat-mercadorias", 6)] }),
    inv({ id: "inv-r2", supplierId: "sup-adega", number: "FT VV/0931", issueDate: "2026-11-27", dueDate: "2026-12-12", totalCents: 46_740, reviewStatus: "to_review", readSource: "layout", lowConfidenceFields: ["dueDate"] }),
    inv({ id: "inv-r3", supplierId: "sup-energia", number: "FT EE/2026/118204", issueDate: "2026-11-25", dueDate: "2026-12-10", totalCents: 61_930, reviewStatus: "to_review" }),
    inv({ id: "inv-r4", supplierId: "sup-embala", number: "FT 2026/771", issueDate: "2026-11-24", dueDate: "2026-12-24", totalCents: 19_680, reviewStatus: "to_review", readSource: "ai", lowConfidenceFields: ["category", "vat"], categoryId: null }),
    inv({ id: "inv-r5", supplierId: "sup-serra", number: "FT LS/55120", issueDate: "2026-11-22", dueDate: "2026-12-07", totalCents: 33_410, reviewStatus: "to_review",
      lines: [line("Mozzarella fior di latte — 10 kg", 21_900, "cat-mercadorias", 6), line("Natas — 6 L", 9_200, "cat-mercadorias", 6)] }),
    // ── Confirmadas: novembro ──
    inv({ id: "inv-c1", supplierId: "sup-imob", number: "FR 2026/11", issueDate: "2026-11-01", dueDate: "2026-11-08", totalCents: 180_000, bankMatchedCents: 180_000 }),
    inv({ id: "inv-c2", supplierId: "sup-atlantico", number: "FT 2026A/4011", issueDate: "2026-11-14", dueDate: "2026-12-14", totalCents: 92_480 }),
    inv({ id: "inv-c3", supplierId: "sup-telecom", number: "FT TE/889120", issueDate: "2026-11-05", dueDate: "2026-11-20", totalCents: 7_990, manualPayment: { method: "company_account", date: "2026-11-19" } }),
    inv({ id: "inv-c4", supplierId: "sup-aguas", number: "FT AC/2026/45120", issueDate: "2026-11-03", dueDate: "2026-11-18", totalCents: 12_840 }),
    inv({ id: "inv-c5", supplierId: "sup-serra", number: "FT LS/54980", issueDate: "2026-11-08", dueDate: "2026-11-23", totalCents: 41_200, bankMatchedCents: 20_000 }),
    inv({ id: "inv-c6", supplierId: "sup-contas", number: "FT GC/2026/112", issueDate: "2026-11-02", dueDate: "2026-11-30", totalCents: 36_900, bankMatchedCents: 36_900 }),
    inv({ id: "inv-c7", supplierId: "sup-adega", number: "NC VV/0044", issueDate: "2026-11-18", dueDate: null, totalCents: -6_150, documentType: "credit_note", bankMatchedCents: -6_150 }),
    inv({ id: "inv-c8", supplierId: "sup-embala", number: "FT 2026/702", issueDate: "2026-11-10", dueDate: "2026-11-10", totalCents: 8_430, manualPayment: { method: "off_bank", date: "2026-11-10" } }),
    // ── Confirmadas: outubro ──
    inv({ id: "inv-o1", supplierId: "sup-imob", number: "FR 2026/10", issueDate: "2026-10-01", dueDate: "2026-10-08", totalCents: 180_000, bankMatchedCents: 180_000 }),
    inv({ id: "inv-o2", supplierId: "sup-energia", number: "FT EE/2026/109877", issueDate: "2026-10-24", dueDate: "2026-11-09", totalCents: 58_310, bankMatchedCents: 58_310 }),
    inv({ id: "inv-o3", supplierId: "sup-atlantico", number: "FT 2026A/3876", issueDate: "2026-10-17", dueDate: "2026-11-16", totalCents: 77_045, bankMatchedCents: 77_045 }),
  ];
}

/** Documentos recebidos por email que «chegam» sozinhos durante a demonstração. */
export const DEMO_EMAIL_FILES = ["fatura-adega-vale-verde.pdf"];
