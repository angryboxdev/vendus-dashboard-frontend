import type { RecurrenceContract, RecurrenceOccurrence } from "../../domain/entities/recurrence.ts";
import type { RecurrencesPort } from "../../domain/ports/out/recurrences.port.ts";
import type { InMemoryFinanceStore } from "./in-memory-finance.adapters.ts";

/** Dados fictícios (protótipo e testes): quatro contratos e as ocorrências de cada mês pedido. */
const CONTRACTS: RecurrenceContract[] = [
  { id: "rec-renda", name: "Renda da loja", supplierId: "sup-imob", payeeName: "Imobiliária Central", categoryId: "cat-renda", kind: "fixed_contract", estimatedCents: 180_000, dayOfMonth: 8, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true },
  { id: "rec-energia", name: "Eletricidade", supplierId: "sup-energia", payeeName: "Energia Exemplo, S.A.", categoryId: "cat-energia", kind: "variable_invoice", estimatedCents: 60_000, dayOfMonth: 10, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true },
  { id: "rec-contas", name: "Contabilidade", supplierId: "sup-contas", payeeName: "Gabinete de Contas Ribeiro", categoryId: "cat-servicos", kind: "recurring_service", estimatedCents: 36_900, dayOfMonth: 30, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true },
  { id: "rec-seguro", name: "Seguro multirriscos", supplierId: null, payeeName: "Seguradora", categoryId: null, kind: "bank_auto", estimatedCents: 9_500, dayOfMonth: 15, status: "paused", startDate: "2025-03-01", endDate: "2026-09-30", requiresInvoice: false },
];

export class InMemoryRecurrencesAdapter implements RecurrencesPort {
  private readonly store: InMemoryFinanceStore;
  private readonly today: () => string;
  /** Alterações feitas (associar fatura), por ocorrência. */
  private readonly changes = new Map<string, Partial<RecurrenceOccurrence>>();
  constructor(store: InMemoryFinanceStore, today: () => string) {
    this.store = store;
    this.today = today;
  }
  async listContracts(): Promise<RecurrenceContract[]> {
    return CONTRACTS;
  }
  async listOccurrences(period: string): Promise<RecurrenceOccurrence[]> {
    const current = this.today().slice(0, 7);
    return CONTRACTS.filter((c) => c.status === "active").map((c) => {
      const id = `occ-${c.id}-${period}`;
      const day = Math.min(c.dayOfMonth, 28);
      // Meses passados pagos, exceto a eletricidade de novembro (à espera da fatura, que já chegou).
      const paid = period < current && !(c.id === "rec-energia" && period === "2026-11");
      const base: RecurrenceOccurrence = {
        id,
        recurrenceId: c.id,
        period,
        dueDate: `${period}-${String(day).padStart(2, "0")}`,
        estimatedCents: c.estimatedCents,
        realCents: paid ? c.estimatedCents : null,
        status: paid ? "paid" : c.requiresInvoice ? "awaiting_invoice" : "forecast",
        invoiceId: null,
        paidAt: paid ? `${period}-${String(day).padStart(2, "0")}` : null,
      };
      return { ...base, ...this.changes.get(id) };
    });
  }
  async linkedInvoiceIds(): Promise<string[]> {
    return [...this.changes.values()].map((c) => c.invoiceId).filter((x): x is string => !!x);
  }
  async linkInvoice(occurrenceId: string, invoiceId: string): Promise<void> {
    const inv = this.store.invoices.find((i) => i.id === invoiceId);
    this.changes.set(occurrenceId, { invoiceId, status: "invoice_linked", realCents: inv ? Math.abs(inv.totalCents) : null });
    this.store.emit();
  }
  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }
}
