import type { RecurrenceContract, RecurrenceOccurrence } from "../../entities/recurrence.ts";

/** Recorrências e ocorrências (fase 1 do novo desenho: ler, associar fatura). */
export interface RecurrencesPort {
  listContracts(): Promise<RecurrenceContract[]>;
  /** Ocorrências de um mês (AAAA-MM). */
  listOccurrences(period: string): Promise<RecurrenceOccurrence[]>;
  /** Faturas já associadas a alguma ocorrência (para não as sugerir outra vez). */
  linkedInvoiceIds(): Promise<string[]>;
  linkInvoice(occurrenceId: string, invoiceId: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}
