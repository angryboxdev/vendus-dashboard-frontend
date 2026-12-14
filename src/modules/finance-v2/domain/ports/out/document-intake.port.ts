import type { ReceivedDocument, FileRejection } from "../../entities/received-document.ts";

/**
 * Ficheiro a enviar para leitura. `handle` é opaco para o domínio (no browser, o `File`); só os
 * adapters o interpretam.
 */
export interface IncomingFile {
  name: string;
  type: string;
  size: number;
  handle: unknown;
}

/** A fila de leitura vive no servidor (Q4/Q11); este port só envia, observa e pede nova tentativa. */
export interface DocumentIntakePort {
  /** Os aceites entram na fila; os recusados pelo servidor voltam com a mensagem exata (nunca em silêncio). */
  submit(files: IncomingFile[], channel?: "upload" | "photo"): Promise<{ accepted: ReceivedDocument[]; rejected: FileRejection[] }>;
  list(): Promise<ReceivedDocument[]>;
  retry(documentId: string): Promise<void>;
  /** «Cancelar» (2026-12-14): tira da fila um documento que ainda não deu fatura. */
  cancel(documentId: string): Promise<void>;
  /** «É fatura — ler com IA»: ler pela IA um documento recusado por não ter QR da AT. */
  readWithAi(documentId: string): Promise<void>;
  /** «Lançar à mão»: rascunho vazio com o ficheiro anexado (a fatura nunca existe sem documento). Devolve o id da fatura. */
  startManualEntry(documentId: string): Promise<string>;
  /** Avisa quando algo mudou (o adapter HTTP fará polling; o de memória emite). Devolve o cancelamento. */
  subscribe(listener: () => void): () => void;
}
