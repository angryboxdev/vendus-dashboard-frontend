import type { Obligation } from "../../domain/entities/obligation.ts";
import type { CategoryCatalog, Subcategory, VatDeductibility } from "../../domain/entities/category-catalog.ts";
import { invoiceCategories } from "../../domain/services/category-rules.ts";
import type { Category, FinanceInvoice, InvoiceEvent, InvoiceLine, InvoiceOrigin, QrVatRow, Supplier } from "../../domain/entities/invoice.ts";

/**
 * Dados FICTÍCIOS do protótipo (nomes, NIF e valores inventados). Nada aqui vem da base de dados.
 */

/**
 * Modelo de categorias do ramo RESTAURAÇÃO (fictício, para o protótipo). As regras de IVA são
 * exemplos para mostrar o ecrã — a validar com o contabilista antes de qualquer uso real.
 */
export const FAKE_DRE_LINES = [
  "Custo das vendas",
  "Gastos com pessoal",
  "Fornecimentos e serviços externos",
  "Instalações",
  "Outros gastos",
  "Fora da operação",
];

export function fakeCatalog(): CategoryCatalog {
  const full = { kind: "full" } as const;
  const sub = (id: string, groupId: string, name: string, stockByDefault = false, vat: VatDeductibility = full): Subcategory => ({ id, groupId, name, vat, stockByDefault, active: true });
  return {
    modelName: "Restauração",
    dreLines: [...FAKE_DRE_LINES],
    groups: [
      { id: "grp-cmv", name: "Custo das vendas", dreLine: "Custo das vendas" },
      { id: "grp-func", name: "Despesas de funcionamento", dreLine: "Fornecimentos e serviços externos" },
      { id: "grp-inst", name: "Instalações", dreLine: "Instalações" },
      { id: "grp-serv", name: "Serviços externos", dreLine: "Fornecimentos e serviços externos" },
      { id: "grp-outros", name: "Outros gastos", dreLine: "Outros gastos" },
    ],
    subcategories: [
      sub("cat-mercadorias", "grp-cmv", "Mercadorias", true),
      sub("cat-bebidas", "grp-cmv", "Bebidas", true),
      sub("cat-embalagens", "grp-cmv", "Embalagens", true),
      sub("cat-energia", "grp-func", "Eletricidade e gás"),
      sub("cat-agua", "grp-func", "Água"),
      sub("cat-telecom", "grp-func", "Comunicações"),
      sub("cat-renda", "grp-inst", "Renda"),
      sub("cat-manutencao", "grp-inst", "Manutenção e reparações"),
      sub("cat-contabilidade", "grp-serv", "Contabilidade"),
      sub("cat-software", "grp-serv", "Software e subscrições"),
      sub("cat-combustivel", "grp-outros", "Combustíveis", false, { kind: "partial", percent: 50 }),
      sub("cat-refeicoes", "grp-outros", "Refeições e representação", false, { kind: "none" }),
    ],
    usage: {},
  };
}

/** Subcategorias como a fatura as vê (derivado do catálogo). */
export const FAKE_CATEGORIES: Category[] = invoiceCategories(fakeCatalog());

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

/**
 * O que o QR da AT traria: base e IVA por taxa, coerentes com o TOTAL (verdade fiscal). Com linhas que
 * batem, agrupa-as por taxa; senão, uma só taxa (a das linhas, ou 23 %) com o total.
 */
export function qrVatFor(totalCents: number, lines: readonly InvoiceLine[]): QrVatRow[] {
  const split = (gross: number, rate: number): QrVatRow => {
    const base = Math.round(gross / (1 + rate / 100));
    return { rate, baseCents: base, vatCents: gross - base };
  };
  const linesTotal = lines.reduce((s, l) => s + l.totalCents, 0);
  if (lines.length > 0 && linesTotal === totalCents) {
    const byRate = new Map<number, number>();
    for (const l of lines) byRate.set(l.vatRate, (byRate.get(l.vatRate) ?? 0) + l.totalCents);
    return [...byRate.entries()].map(([rate, g]) => split(g, rate));
  }
  return [split(totalCents, lines[0]?.vatRate ?? 23)];
}

/** Utilizadora fictícia da demonstração. */
export const DEMO_USER = "Ana Ribeiro";
export const DEMO_ACCOUNT = "Conta à ordem ···4821";

const READ_LABEL = { qr_at: "Lida pelo QR da AT", layout: "Lida pelo modelo do fornecedor", ai: "Lida por IA", unknown: "Lida" } as const;
const CHANNEL_LABEL = { upload: "Carregada", photo: "Fotografada", email: "Recebida por email", manual: "Lançada à mão" } as const;

/** Linha do tempo coerente com o estado da fatura (dados fictícios). */
export function buildHistory(i: Pick<FinanceInvoice, "origin" | "readSource" | "reviewStatus" | "issueDate" | "manualPayment" | "bankMovements">): InvoiceEvent[] {
  const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
  const events: InvoiceEvent[] = [
    { at: i.origin.at, label: i.origin.channel === "email" && i.origin.emailFrom ? `${CHANNEL_LABEL.email} de ${i.origin.emailFrom}` : CHANNEL_LABEL[i.origin.channel], by: i.origin.by },
  ];
  if (i.origin.channel !== "manual") events.push({ at: plus(i.origin.at, 1), label: READ_LABEL[i.readSource], by: null });
  if (i.reviewStatus === "confirmed") events.push({ at: plus(i.origin.at, 60 * 20), label: "Confirmada", by: DEMO_USER });
  if (i.manualPayment) events.push({ at: `${i.manualPayment.date}T18:00:00.000Z`, label: i.manualPayment.method === "off_bank" ? "Pagamento registado — fora do banco" : "Pagamento registado — conta da empresa", by: DEMO_USER });
  for (const m of i.bankMovements) events.push({ at: `${m.date}T08:00:00.000Z`, label: `Movimento do banco associado (${m.account})`, by: null });
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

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
  origin?: Partial<InvoiceOrigin>;
}): FinanceInvoice {
  const supplier = FAKE_SUPPLIERS.find((s) => s.id === p.supplierId)!;
  const categoryId = p.categoryId === undefined ? (SUPPLIER_HISTORY[p.supplierId] ?? null) : p.categoryId;
  const stock = FAKE_CATEGORIES.find((c) => c.id === categoryId)?.stockByDefault ?? false;
  const origin: InvoiceOrigin = { channel: "upload", at: `${p.issueDate}T09:30:00.000Z`, by: DEMO_USER, emailFrom: null, ...p.origin };
  const bankMovements = p.bankMatchedCents
    ? [{ date: p.dueDate ?? p.issueDate, account: DEMO_ACCOUNT, description: `${p.supplierId === "sup-energia" || p.supplierId === "sup-aguas" ? "DD" : "TRF"} ${supplier.name.toUpperCase().slice(0, 22)}`, amountCents: p.bankMatchedCents }]
    : [];
  const readSource = p.readSource ?? "qr_at";
  const reviewStatus = p.reviewStatus ?? "confirmed";
  const manualPayment = p.manualPayment ?? null;
  return {
    origin,
    bankMovements,
    history: buildHistory({ origin, readSource, reviewStatus, issueDate: p.issueDate, manualPayment, bankMovements }),
    qrVat: readSource === "qr_at" ? qrVatFor(p.totalCents, p.lines ?? []) : null,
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
  // Número de lançamento fictício pela ordem de entrada (como o servidor faz); a ordem da lista não muda.
  const list = seedList();
  const order = [...list].sort((x, y) => x.origin.at.localeCompare(y.origin.at) || x.id.localeCompare(y.id)).map((i) => i.id);
  return list.map((inv) => ({ ...inv, entryNumber: order.indexOf(inv.id) + 1 }));
}

function seedList(): FinanceInvoice[] {
  return [
    // ── Por rever ──
    inv({ id: "inv-r1", supplierId: "sup-atlantico", number: "FT 2026A/4182", issueDate: "2026-11-28", dueDate: "2026-12-28", totalCents: 84_215, reviewStatus: "to_review",
      lines: [line("Farinha tipo 00 — 25 kg", 38_745, "cat-mercadorias", 6), line("Tomate pelado — 12 latas", 24_120, "cat-mercadorias", 6), line("Azeite virgem extra — 5 L", 21_350, "cat-mercadorias", 6)] }),
    inv({ id: "inv-r2", origin: { channel: "email", by: null, emailFrom: "faturacao@adegavaleverde.exemplo" }, supplierId: "sup-adega", number: "FT VV/0931", issueDate: "2026-11-27", dueDate: "2026-12-12", totalCents: 46_740, reviewStatus: "to_review", readSource: "layout", lowConfidenceFields: ["dueDate"] }),
    inv({ id: "inv-r3", supplierId: "sup-energia", number: "FT EE/2026/118204", issueDate: "2026-11-25", dueDate: "2026-12-10", totalCents: 61_930, reviewStatus: "to_review" }),
    inv({ id: "inv-r4", supplierId: "sup-embala", number: "FT 2026/771", issueDate: "2026-11-24", dueDate: "2026-12-24", totalCents: 19_680, reviewStatus: "to_review", readSource: "ai", lowConfidenceFields: ["category", "vat"], categoryId: null,
      // A IA leu os valores SEM IVA (100,00 + 60,00 → com 23 % dá 196,80).
      lines: [line("Caixas de pizza 33 cm — 100 un.", 10_000, null), line("Sacos kraft — 200 un.", 6_000, null)] }),
    inv({ id: "inv-r5", supplierId: "sup-serra", number: "FT LS/55120", issueDate: "2026-11-22", dueDate: "2026-12-07", totalCents: 33_410, reviewStatus: "to_review",
      lines: [line("Mozzarella fior di latte — 10 kg", 21_900, "cat-mercadorias", 6), line("Natas — 6 L", 9_200, "cat-mercadorias", 6)] }),
    // ── Confirmadas: novembro ──
    inv({ id: "inv-c1", supplierId: "sup-imob", number: "FR 2026/11", issueDate: "2026-11-01", dueDate: "2026-11-08", totalCents: 180_000, bankMatchedCents: 180_000 }),
    inv({ id: "inv-c2", origin: { channel: "email", by: null, emailFrom: "faturas@atlantico.exemplo" }, supplierId: "sup-atlantico", number: "FT 2026A/4011", issueDate: "2026-11-14", dueDate: "2026-12-14", totalCents: 92_480,
      lines: [line("Farinha tipo 00 — 25 kg × 2", 41_330, "cat-mercadorias", 6), line("Queijo ralado — 5 kg", 22_150, "cat-mercadorias", 6), line("Detergente industrial — 10 L", 29_000, "cat-mercadorias", 23)] }),
    inv({ id: "inv-c3", origin: { channel: "email", by: null, emailFrom: "nao-responder@telecom.exemplo" }, supplierId: "sup-telecom", number: "FT TE/889120", issueDate: "2026-11-05", dueDate: "2026-11-20", totalCents: 7_990, manualPayment: { method: "company_account", date: "2026-11-19" } }),
    inv({ id: "inv-c4", supplierId: "sup-aguas", number: "FT AC/2026/45120", issueDate: "2026-11-03", dueDate: "2026-11-18", totalCents: 12_840 }),
    inv({ id: "inv-c5", supplierId: "sup-serra", number: "FT LS/54980", issueDate: "2026-11-08", dueDate: "2026-11-23", totalCents: 41_200, bankMatchedCents: 20_000 }),
    inv({ id: "inv-c6", supplierId: "sup-contas", number: "FT GC/2026/112", issueDate: "2026-11-02", dueDate: "2026-11-30", totalCents: 36_900, bankMatchedCents: 36_900 }),
    inv({ id: "inv-c7", supplierId: "sup-adega", number: "NC VV/0044", issueDate: "2026-11-18", dueDate: null, totalCents: -6_150, documentType: "credit_note", bankMatchedCents: -6_150 }),
    inv({ id: "inv-c8", origin: { channel: "photo" }, supplierId: "sup-embala", number: "FT 2026/702", issueDate: "2026-11-10", dueDate: "2026-11-10", totalCents: 8_430, manualPayment: { method: "off_bank", date: "2026-11-10" } }),
    // «A pagar»: nota de crédito por aplicar e fatura sem vencimento.
    inv({ id: "inv-c9", supplierId: "sup-atlantico", number: "NC 2026A/0412", issueDate: "2026-11-26", dueDate: null, totalCents: -4_560, documentType: "credit_note" }),
    inv({ id: "inv-c10", supplierId: "sup-atlantico", number: "FT 2026A/4105", issueDate: "2026-11-21", dueDate: null, totalCents: 15_320 }),
    // ── Confirmadas: outubro ──
    inv({ id: "inv-o1", supplierId: "sup-imob", number: "FR 2026/10", issueDate: "2026-10-01", dueDate: "2026-10-08", totalCents: 180_000, bankMatchedCents: 180_000 }),
    inv({ id: "inv-o2", supplierId: "sup-energia", number: "FT EE/2026/109877", issueDate: "2026-10-24", dueDate: "2026-11-09", totalCents: 58_310, bankMatchedCents: 58_310 }),
    inv({ id: "inv-o3", supplierId: "sup-atlantico", number: "FT 2026A/3876", issueDate: "2026-10-17", dueDate: "2026-11-16", totalCents: 77_045, bankMatchedCents: 77_045 }),
    // Em atraso há mais de 30 dias, com possíveis pagamentos no extrato (B8).
    inv({ id: "inv-o4", supplierId: "sup-embala", number: "FT 2026/655", issueDate: "2026-09-20", dueDate: "2026-10-20", totalCents: 23_370 }),
  ];
}

/**
 * Movimentos de saída do extrato ainda sem documento (FICTÍCIOS): servem às «Possíveis pagamentos no
 * banco» da fatura FT 2026/655 — um com o nome do fornecedor, um só com valor e data próxima e um só
 * com o valor.
 */
export interface FakeFreeMovement {
  id: string;
  date: string;
  description: string;
  amountCents: number;
}
export function fakeFreeMovements(): FakeFreeMovement[] {
  return [
    { id: "mov-f1", date: "2026-10-21", description: "TRF EMBALAMAIS LDA", amountCents: 23_370 },
    { id: "mov-f2", date: "2026-10-30", description: "PAG SERVICOS 4471", amountCents: 23_400 },
    { id: "mov-f3", date: "2026-11-27", description: "TRF 0045122", amountCents: 23_370 },
    { id: "mov-f4", date: "2026-11-12", description: "COMPRA CARTAO 8812", amountCents: 4_215 },
  ];
}

/** Documentos recebidos por email que «chegam» sozinhos durante a demonstração. */
export const DEMO_EMAIL_FILES = ["fatura-adega-vale-verde.pdf"];

/**
 * «A pagar»: ocorrências de recorrências e compromissos pontuais (FICTÍCIOS). Inclui um caso de
 * fatura sugerida (água de novembro: a ocorrência e a fatura contam a dobrar até se decidir) e um
 * débito direto pago à mão à espera do extrato, com a fatura em falta.
 */
export function fakeObligations(): Obligation[] {
  const base = { bankMatchedCents: 0, manualPayment: null, cancelled: false, invoiceId: null, suggestedInvoiceIds: [] as string[], createdOn: "2026-11-01" };
  const occ = (recurrenceName: string, period: string, requiresInvoice = true) => ({ kind: "occurrence" as const, recurrenceName, period, requiresInvoice });
  return [
    { ...base, id: "occ-renda-12", origin: occ("Renda", "2026-12"), supplierId: "sup-imob", payeeName: "Imobiliária Central", categoryId: "cat-renda", dueDate: "2026-12-08", amountCents: 180_000, estimated: false },
    { ...base, id: "occ-agua-11", origin: occ("Água", "2026-11"), supplierId: "sup-aguas", payeeName: "Águas do Concelho", categoryId: "cat-agua", dueDate: "2026-11-18", amountCents: 12_500, estimated: true, suggestedInvoiceIds: ["inv-c4"] },
    { ...base, id: "occ-net-12", origin: occ("Internet e telefone", "2026-12"), supplierId: "sup-telecom", payeeName: "Telecom Exemplo", categoryId: "cat-telecom", dueDate: "2026-12-02", amountCents: 7_990, estimated: false, manualPayment: { method: "company_account", date: "2026-12-02" } },
    { ...base, id: "occ-luz-12", origin: occ("Eletricidade", "2026-12"), supplierId: "sup-energia", payeeName: "Energia Exemplo, S.A.", categoryId: "cat-energia", dueDate: "2027-01-10", amountCents: 60_000, estimated: true },
    { ...base, id: "occ-sal-12", origin: occ("Salários", "2026-12", false), supplierId: null, payeeName: "Colaboradores (salários)", categoryId: null, dueDate: "2026-12-31", amountCents: 1_240_000, estimated: false },
    { ...base, id: "occ-ss-11", origin: occ("Segurança Social", "2026-11", false), supplierId: null, payeeName: "Segurança Social", categoryId: null, dueDate: "2026-12-20", amountCents: 315_000, estimated: true },
    { ...base, id: "cmt-caucao", origin: { kind: "commitment", documentName: "aviso-caucao.pdf" }, supplierId: "sup-energia", payeeName: "Energia Exemplo, S.A.", categoryId: "cat-energia", dueDate: "2026-12-15", amountCents: 50_000, estimated: false },
  ];
}

/** Até onde há extratos importados (protótipo). */
export const FAKE_STATEMENTS_COVER_UNTIL = "2026-11-30";
