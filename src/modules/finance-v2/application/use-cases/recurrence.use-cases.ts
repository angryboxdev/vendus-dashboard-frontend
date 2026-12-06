import { RecurrenceValidationError, type RecurrenceContract, type RecurrenceDraft, type RecurrenceEmployee } from "../../domain/entities/recurrence.ts";
import type { ChangeRecurrenceStatusPort, GetRecurrenceMonthPort, LinkOccurrenceInvoicePort, ListRecurrenceEmployeesPort, ListRecurrencesPort, SaveRecurrencePort } from "../../domain/ports/in/finance.ports.ts";
import { validateRecurrenceDraft } from "../../domain/services/recurrence-form.ts";
import type { InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";
import type { RecurrencesPort } from "../../domain/ports/out/recurrences.port.ts";
import { buildRecurrenceMonth, type RecurrenceMonth } from "../../domain/services/recurrence-month.ts";

/** «Este mês»: ocorrências do mês, com o progresso e as faturas a associar. */
export class GetRecurrenceMonthUseCase implements GetRecurrenceMonthPort {
  private readonly port: RecurrencesPort;
  private readonly invoices: InvoiceApiPort;
  private readonly today: () => string;
  constructor(port: RecurrencesPort, invoices: InvoiceApiPort, today: () => string) {
    this.port = port;
    this.invoices = invoices;
    this.today = today;
  }
  async execute(period: string): Promise<RecurrenceMonth> {
    const [contracts, occurrences, invoices, linked] = await Promise.all([
      this.port.listContracts(),
      this.port.listOccurrences(period),
      this.invoices.list(),
      this.port.linkedInvoiceIds().catch(() => [] as string[]),
    ]);
    return buildRecurrenceMonth(period, contracts, occurrences, invoices, linked, this.today());
  }
}

/** «Todas»: os contratos, ativos primeiro e por nome. */
export class ListRecurrencesUseCase implements ListRecurrencesPort {
  private readonly port: RecurrencesPort;
  constructor(port: RecurrencesPort) {
    this.port = port;
  }
  async execute(): Promise<RecurrenceContract[]> {
    const order = { active: 0, paused: 1, closed: 2 } as const;
    return (await this.port.listContracts()).sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, "pt"));
  }
}

/** Associar a fatura sugerida (ou escolhida) a uma ocorrência. */
export class LinkOccurrenceInvoiceUseCase implements LinkOccurrenceInvoicePort {
  private readonly port: RecurrencesPort;
  constructor(port: RecurrencesPort) {
    this.port = port;
  }
  execute(occurrenceId: string, invoiceId: string): Promise<void> {
    return this.port.linkInvoice(occurrenceId, invoiceId);
  }
}

/**
 * Gravar uma recorrência (fase 2): valida como o servidor, cria ou altera e, se houver, envia o
 * documento base. Se o documento falhar, a recorrência fica gravada e o erro diz-se à parte.
 */
export class SaveRecurrenceUseCase implements SaveRecurrencePort {
  private readonly port: RecurrencesPort;
  constructor(port: RecurrencesPort) {
    this.port = port;
  }
  async execute(input: { id: string | null; draft: RecurrenceDraft; document?: File | null }): Promise<string> {
    const draft: RecurrenceDraft = { ...input.draft, name: input.draft.name.trim(), payeeName: input.draft.payeeName.trim(), notes: input.draft.notes.trim() };
    const problems = validateRecurrenceDraft(draft, input.id ? "edit" : "create");
    if (problems.length) throw new RecurrenceValidationError(problems);
    const id = input.id ?? (await this.port.create(draft));
    if (input.id) await this.port.update(input.id, draft);
    if (input.document) await this.port.uploadDocument(id, input.document);
    return id;
  }
}

export class ChangeRecurrenceStatusUseCase implements ChangeRecurrenceStatusPort {
  private readonly port: RecurrencesPort;
  constructor(port: RecurrencesPort) {
    this.port = port;
  }
  execute(id: string, action: "pause" | "resume" | "close", closedAt?: string): Promise<void> {
    if (action === "close" && !closedAt) throw new RecurrenceValidationError(["Diga a data em que termina."]);
    return this.port.changeStatus(id, action, closedAt);
  }
}

/** Colaboradores para os salários: ativos primeiro, por nome. */
export class ListRecurrenceEmployeesUseCase implements ListRecurrenceEmployeesPort {
  private readonly port: RecurrencesPort;
  constructor(port: RecurrencesPort) {
    this.port = port;
  }
  async execute(): Promise<RecurrenceEmployee[]> {
    return (await this.port.listEmployees().catch(() => [] as RecurrenceEmployee[])).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "pt"));
  }
}
