import type { RecurrenceContract, RecurrenceDraft, RecurrenceEmployee, RecurrenceOccurrence } from "../../domain/entities/recurrence.ts";
import type { RecurrencesPort } from "../../domain/ports/out/recurrences.port.ts";
import type { InMemoryFinanceStore } from "./in-memory-finance.adapters.ts";

/** Dados fictícios (protótipo e testes): quatro contratos e as ocorrências de cada mês pedido. */
const SEED: RecurrenceContract[] = [
  { id: "rec-renda", name: "Renda da loja", supplierId: "sup-imob", payeeName: "Imobiliária Central", categoryId: "cat-renda", kind: "fixed_contract", estimatedCents: 180_000, dayOfMonth: 8, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true },
  { id: "rec-energia", name: "Eletricidade", supplierId: "sup-energia", payeeName: "Energia Exemplo, S.A.", categoryId: "cat-energia", kind: "variable_invoice", estimatedCents: 60_000, dayOfMonth: 10, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: true },
  // Termina a 31/12 (aviso «termina em N dias»).
  { id: "rec-contas", name: "Contabilidade", supplierId: "sup-contas", payeeName: "Gabinete de Contas Ribeiro", categoryId: "cat-servicos", kind: "recurring_service", estimatedCents: 36_900, dayOfMonth: 30, status: "active", startDate: "2025-01-01", endDate: "2026-12-31", requiresInvoice: true },
  // Dois salários ativos (agrupam-se numa linha): um «Pessoal», outro antigo «Contrato fixo» com colaborador.
  { id: "rec-sal-ana", name: "Salário — Ana Exemplo", supplierId: null, payeeName: "Ana Exemplo", categoryId: null, kind: "payroll", estimatedCents: 95_000, dayOfMonth: 5, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: false, employeeId: "emp-1" },
  { id: "rec-sal-bruno", name: "Salário — Bruno Fictício", supplierId: null, payeeName: "Bruno Fictício", categoryId: null, kind: "fixed_contract", estimatedCents: 90_000, dayOfMonth: 5, status: "active", startDate: "2025-01-01", endDate: null, requiresInvoice: false, employeeId: "emp-2" },
  // Salário antigo: «Contrato fixo» com colaborador e uma categoria que não está na lista (caso-limite da edição).
  { id: "rec-salario", name: "Salário — Carla Antiga", supplierId: null, payeeName: "Carla Antiga", categoryId: "cat-fora-da-lista", kind: "fixed_contract", estimatedCents: 85_000, dayOfMonth: 5, status: "paused", startDate: "2025-01-01", endDate: "2026-11-30", requiresInvoice: false, employeeId: "emp-3" },
  { id: "rec-seguro", name: "Seguro multirriscos", supplierId: null, payeeName: "Seguradora", categoryId: null, kind: "bank_auto", estimatedCents: 9_500, dayOfMonth: 15, status: "paused", startDate: "2025-03-01", endDate: "2026-09-30", requiresInvoice: false },
];

export class InMemoryRecurrencesAdapter implements RecurrencesPort {
  private readonly store: InMemoryFinanceStore;
  private readonly today: () => string;
  /** Alterações feitas (associar fatura), por ocorrência. */
  private readonly changes = new Map<string, Partial<RecurrenceOccurrence>>();
  private contracts: RecurrenceContract[] = SEED.map((c) => ({ ...c, plannedEndDate: c.status === "paused" ? null : c.endDate }));
  private seq = 0;
  constructor(store: InMemoryFinanceStore, today: () => string) {
    this.store = store;
    this.today = today;
  }
  async listContracts(): Promise<RecurrenceContract[]> {
    return this.contracts;
  }
  async listOccurrences(period: string): Promise<RecurrenceOccurrence[]> {
    const current = this.today().slice(0, 7);
    return this.contracts.filter((c) => c.status === "active" && c.startDate.slice(0, 7) <= period).map((c) => {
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
        // A eletricidade tem vindo 15 % acima do previsto (sugestão «ajustar o previsto»).
        realCents: paid ? (c.id === "rec-energia" ? 69_000 : c.estimatedCents) : null,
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
  private fromDraft(id: string, d: RecurrenceDraft, status: RecurrenceContract["status"]): RecurrenceContract {
    return {
      id, name: d.name, supplierId: d.supplierId, payeeName: d.payeeName, categoryId: d.categoryId, kind: d.kind, estimatedCents: d.estimatedCents,
      dayOfMonth: d.dayOfMonth, status, startDate: d.startDate, endDate: d.endDate, plannedEndDate: d.endDate, requiresInvoice: d.requiresInvoice,
      employeeId: d.employeeId, paymentMethod: d.paymentMethod, paymentPeriodOffset: d.paymentPeriodOffset, vat: d.vat, notes: d.notes || null,
    };
  }
  async create(d: RecurrenceDraft): Promise<string> {
    this.seq += 1;
    const id = `rec-new-${this.seq}`;
    this.contracts = [...this.contracts, this.fromDraft(id, d, "active")];
    this.store.emit();
    return id;
  }
  async update(id: string, d: RecurrenceDraft): Promise<void> {
    this.contracts = this.contracts.map((c) => (c.id === id ? { ...this.fromDraft(id, d, c.status), startDate: c.startDate } : c));
    this.store.emit();
  }
  async changeStatus(id: string, action: "pause" | "resume" | "close", closedAt?: string): Promise<void> {
    const status = action === "pause" ? "paused" : action === "resume" ? "active" : "closed";
    this.contracts = this.contracts.map((c) => (c.id === id ? { ...c, status, endDate: action === "close" ? (closedAt ?? null) : action === "pause" ? this.today() : c.plannedEndDate ?? null } : c));
    this.store.emit();
  }
  async uploadDocument(id: string, file: File): Promise<void> {
    void id;
    void file;
  }
  async listContractOccurrences(id: string): Promise<RecurrenceOccurrence[]> {
    // Os últimos 6 meses até ao atual, desta recorrência.
    const current = this.today().slice(0, 7);
    const months = [0, 1, 2, 3, 4, 5].map((k) => new Date(Date.UTC(+current.slice(0, 4), +current.slice(5, 7) - 1 - k, 1)).toISOString().slice(0, 7));
    return (await Promise.all(months.map((p) => this.listOccurrences(p)))).flat().filter((o) => o.recurrenceId === id);
  }
  async listEmployees(): Promise<RecurrenceEmployee[]> {
    return [
      { id: "emp-1", name: "Ana Exemplo", active: true },
      { id: "emp-2", name: "Bruno Fictício", active: true },
      { id: "emp-3", name: "Carla Antiga", active: false },
    ];
  }
}
