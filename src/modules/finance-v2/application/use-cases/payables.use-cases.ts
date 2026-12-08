import { PayablesValidationError, type CommitmentDraft, type Obligation } from "../../domain/entities/obligation.ts";
import { outstandingCents } from "../../domain/entities/payment-state.ts";
import type { InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";
import type { PayablesPort } from "../../domain/ports/out/payables.port.ts";
import { planBatchPayment, type BatchPaymentCommand, type BatchPlan } from "../../domain/services/batch-payment.ts";
import { buildPayables, commitmentProblems, type PayableItem } from "../../domain/services/payables.ts";
import type {
  CancelObligationPort,
  CreateCommitmentPort,
  DismissSuggestionPort,
  LinkInvoiceToObligationPort,
  ListPayablesPort,
  PayablesView,
  RegisterBatchPaymentPort,
  SetInvoiceDueDatePort,
} from "../../domain/ports/in/finance.ports.ts";

type Today = () => string;

async function currentItems(invoices: InvoiceApiPort, payables: PayablesPort, today: string): Promise<{ items: PayableItem[]; obligations: Obligation[] }> {
  const [inv, obligations] = await Promise.all([invoices.list(), payables.listObligations()]);
  return { items: buildPayables(inv, obligations, today), obligations };
}

export class ListPayablesUseCase implements ListPayablesPort {
  private readonly invoices: InvoiceApiPort;
  private readonly payables: PayablesPort;
  private readonly today: Today;
  constructor(invoices: InvoiceApiPort, payables: PayablesPort, today: Today) {
    this.invoices = invoices;
    this.payables = payables;
    this.today = today;
  }
  async execute(): Promise<PayablesView> {
    const today = this.today();
    const [{ items, obligations }, statementsCoverUntil, balance] = await Promise.all([currentItems(this.invoices, this.payables, today), this.payables.statementsCoverUntil(), this.payables.bankBalance()]);
    return { today, items, obligations, statementsCoverUntil, balance };
  }
}

export class RegisterBatchPaymentUseCase implements RegisterBatchPaymentPort {
  private readonly invoices: InvoiceApiPort;
  private readonly payables: PayablesPort;
  private readonly today: Today;
  constructor(invoices: InvoiceApiPort, payables: PayablesPort, today: Today) {
    this.invoices = invoices;
    this.payables = payables;
    this.today = today;
  }
  /** Recusa (PayablesValidationError) com as razões; devolve o plano gravado. */
  async execute(cmd: BatchPaymentCommand): Promise<BatchPlan> {
    const { items } = await currentItems(this.invoices, this.payables, this.today());
    const result = planBatchPayment(items, cmd);
    if (!result.ok) throw new PayablesValidationError(result.problems);
    await this.payables.applyBatchPayment(result.plan, { method: cmd.method, date: cmd.date, mode: cmd.mode });
    return result.plan;
  }
}

export class CreateCommitmentUseCase implements CreateCommitmentPort {
  private readonly payables: PayablesPort;
  constructor(payables: PayablesPort) {
    this.payables = payables;
  }
  async execute(draft: CommitmentDraft): Promise<string> {
    const problems = commitmentProblems(draft);
    if (problems.length) throw new PayablesValidationError(problems);
    return this.payables.createCommitment({ ...draft, payeeName: draft.payeeName.trim() });
  }
}

export class CancelObligationUseCase implements CancelObligationPort {
  private readonly payables: PayablesPort;
  private readonly today: Today;
  constructor(payables: PayablesPort, today: Today) {
    this.payables = payables;
    this.today = today;
  }
  /** Só enquanto nada foi pago (Q14). */
  async execute(id: string): Promise<void> {
    const o = (await this.payables.listObligations()).find((x) => x.id === id);
    if (!o) return;
    const items = buildPayables([], [o], this.today());
    const untouched = o.bankMatchedCents === 0 && !o.manualPayment && items.every((i) => outstandingCents(i.state) === o.amountCents);
    if (!untouched) throw new PayablesValidationError(["Já tem pagamentos — não pode ser cancelado."]);
    await this.payables.cancelObligation(id);
  }
}

export class LinkInvoiceToObligationUseCase implements LinkInvoiceToObligationPort {
  private readonly payables: PayablesPort;
  constructor(payables: PayablesPort) {
    this.payables = payables;
  }
  execute(obligationId: string, invoiceId: string): Promise<void> {
    return this.payables.linkInvoice(obligationId, invoiceId);
  }
}

export class DismissSuggestionUseCase implements DismissSuggestionPort {
  private readonly payables: PayablesPort;
  constructor(payables: PayablesPort) {
    this.payables = payables;
  }
  execute(obligationId: string, invoiceId: string): Promise<void> {
    return this.payables.dismissSuggestion(obligationId, invoiceId);
  }
}

export class SetInvoiceDueDateUseCase implements SetInvoiceDueDatePort {
  private readonly payables: PayablesPort;
  constructor(payables: PayablesPort) {
    this.payables = payables;
  }
  async execute(invoiceId: string, dueDate: string): Promise<void> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new PayablesValidationError(["Data de vencimento inválida."]);
    return this.payables.setInvoiceDueDate(invoiceId, dueDate);
  }
}
