import type { RecurrenceContract } from "../../domain/entities/recurrence.ts";
import type { GetRecurrenceMonthPort, LinkOccurrenceInvoicePort, ListRecurrencesPort } from "../../domain/ports/in/finance.ports.ts";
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
