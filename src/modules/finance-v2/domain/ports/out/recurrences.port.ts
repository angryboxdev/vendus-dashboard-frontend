import type { RecurrenceContract, RecurrenceDraft, RecurrenceEmployee, RecurrenceOccurrence } from "../../entities/recurrence.ts";

/** Recorrências e ocorrências (fase 1 do novo desenho: ler, associar fatura). */
export interface RecurrencesPort {
  listContracts(): Promise<RecurrenceContract[]>;
  /** Ocorrências de um mês (AAAA-MM). */
  listOccurrences(period: string): Promise<RecurrenceOccurrence[]>;
  /** Faturas já associadas a alguma ocorrência (para não as sugerir outra vez). */
  linkedInvoiceIds(): Promise<string[]>;
  linkInvoice(occurrenceId: string, invoiceId: string): Promise<void>;
  /** Fase 2 (2026-12-06): criar/editar no novo desenho. Devolve o id. */
  create(draft: RecurrenceDraft): Promise<string>;
  update(id: string, draft: RecurrenceDraft): Promise<void>;
  /** Pausar, retomar ou encerrar (encerrar precisa da data). */
  changeStatus(id: string, action: "pause" | "resume" | "close", closedAt?: string): Promise<void>;
  /** Documento base (contrato, por exemplo). */
  uploadDocument(id: string, file: File): Promise<void>;
  listEmployees(): Promise<RecurrenceEmployee[]>;
  /** Fase 3: todos os pagamentos de uma recorrência (histórico na ficha). */
  listContractOccurrences(id: string): Promise<RecurrenceOccurrence[]>;
  subscribe(listener: () => void): () => void;
}
