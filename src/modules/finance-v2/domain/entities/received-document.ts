/**
 * Documento recebido (CONTEXT.md): um ficheiro que entrou para ser lido como fatura — por upload ou
 * email — antes de ser fatura. A leitura acontece no servidor; a UI só observa.
 */

export type ReceivedDocumentChannel = "upload" | "email";

export type ReceivedDocumentStatus =
  | "received"
  | "reading"
  | "ready"
  | "duplicate"
  | "not_invoice"
  | "read_error";

export interface ReceivedDocument {
  id: string;
  fileName: string;
  channel: ReceivedDocumentChannel;
  status: ReceivedDocumentStatus;
  /** Tentativas de leitura feitas pelo servidor (máx. MAX_READ_ATTEMPTS automáticas). */
  attempts: number;
  /** Fatura em rascunho criada pela leitura (estado `ready`) ou a existente (estado `duplicate`). */
  invoiceId: string | null;
  errorMessage: string | null;
  /** A fatura foi confirmada sozinha (Q12c: QR da AT + fornecedor conhecido + categoria do histórico). */
  autoConfirmed: boolean;
  /** ISO 8601 */
  receivedAt: string;
  /** A ler desde (ISO 8601), quando o servidor o diz. */
  readingSince?: string | null;
  /** Falhou e volta a tentar sozinho a esta hora (ISO); «Tentar agora» antecipa-a. */
  nextAttemptAt?: string | null;
  /** Porque não foi lida (ex.: `no_qr` = sem QR da AT). */
  errorCode?: string | null;
  /** Já em «Por rever» (lida pelo QR); as linhas ainda se estão a ler em segundo plano (2026-12-06). */
  linesPending?: boolean;
}

/** Ainda há trabalho no servidor: a ler o documento, ou já pronta mas com as linhas por ler. */
export const isStillWorking = (d: Pick<ReceivedDocument, "status" | "linesPending">) => d.status === "received" || d.status === "reading" || (d.status === "ready" && !!d.linesPending);

/** «É fatura — ler com IA»: só num documento recusado por não ter QR da AT (decisão B, 2026-12-05). */
export const canReadWithAi = (d: Pick<ReceivedDocument, "status" | "errorCode">) => d.status === "not_invoice" && d.errorCode === "no_qr";

/** Normal: uns segundos (QR/modelo) a 10–40 s (IA). A partir daqui, o ecrã avisa que está a demorar. */
export const SLOW_READING_MS = 30_000;

export function isSlowReading(d: Pick<ReceivedDocument, "status" | "readingSince">, now: Date): boolean {
  return d.status === "reading" && !!d.readingSince && now.getTime() - Date.parse(d.readingSince) > SLOW_READING_MS;
}

export const MAX_READ_ATTEMPTS = 3;
export const MAX_FILES_PER_SUBMISSION = 50;
export const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const RECEIVED_STATUS_LABEL: Record<ReceivedDocumentStatus, string> = {
  received: "Na fila",
  reading: "A ler…",
  ready: "Pronta a rever",
  duplicate: "Já existia",
  not_invoice: "Não é fatura",
  read_error: "Erro de leitura",
};

const IN_PROGRESS: ReadonlySet<ReceivedDocumentStatus> = new Set(["received", "reading"]);

export function isInProgress(doc: ReceivedDocument): boolean {
  return IN_PROGRESS.has(doc.status);
}

export function needsAttention(doc: ReceivedDocument): boolean {
  return doc.status === "read_error" || doc.status === "not_invoice";
}

export interface IntakeProgress {
  total: number;
  done: number;
  inProgress: number;
  ready: number;
  autoConfirmed: number;
  duplicates: number;
  failed: number;
  /** 0–100 */
  percent: number;
}

/** Progresso de um lote (os documentos que a barra está a seguir). */
export function summarizeIntake(docs: readonly ReceivedDocument[]): IntakeProgress {
  const inProgress = docs.filter(isInProgress).length;
  const ready = docs.filter((d) => d.status === "ready" && !d.autoConfirmed).length;
  const autoConfirmed = docs.filter((d) => d.status === "ready" && d.autoConfirmed).length;
  const duplicates = docs.filter((d) => d.status === "duplicate").length;
  const failed = docs.filter(needsAttention).length;
  const done = docs.length - inProgress;
  return {
    total: docs.length,
    done,
    inProgress,
    ready,
    autoConfirmed,
    duplicates,
    failed,
    percent: docs.length === 0 ? 0 : Math.round((done / docs.length) * 100),
  };
}

/** Ficheiro recusado: pelo browser (tipo, tamanho) ou pelo servidor (ex.: conteúdo que não é PDF/JPG/PNG), com a mensagem exata. */
export type FileRejection = { fileName: string; reason: "type" | "size" | "empty" | "content"; message?: string };

/** Validação do lado do cliente antes de enviar (o servidor valida outra vez). */
export function validateFiles(files: ReadonlyArray<{ name: string; type: string; size: number }>): {
  accepted: number[];
  rejected: FileRejection[];
  tooMany: boolean;
} {
  const accepted: number[] = [];
  const rejected: FileRejection[] = [];
  files.forEach((f, i) => {
    if (!(ACCEPTED_TYPES as readonly string[]).includes(f.type)) rejected.push({ fileName: f.name, reason: "type" });
    else if (f.size > MAX_FILE_BYTES) rejected.push({ fileName: f.name, reason: "size" });
    else accepted.push(i);
  });
  return { accepted: accepted.slice(0, MAX_FILES_PER_SUBMISSION), rejected, tooMany: accepted.length > MAX_FILES_PER_SUBMISSION };
}

/** Texto da notificação no fim de um lote. */
export function completionMessage(p: IntakeProgress): string {
  const parts: string[] = [];
  if (p.ready > 0) parts.push(p.ready === 1 ? "1 fatura pronta a rever" : `${p.ready} faturas prontas a rever`);
  if (p.autoConfirmed > 0) parts.push(p.autoConfirmed === 1 ? "1 confirmada automaticamente" : `${p.autoConfirmed} confirmadas automaticamente`);
  if (p.duplicates > 0) parts.push(p.duplicates === 1 ? "1 já existia" : `${p.duplicates} já existiam`);
  if (p.failed > 0) parts.push(p.failed === 1 ? "1 precisa de atenção" : `${p.failed} precisam de atenção`);
  return parts.join(" · ") || "Leitura concluída";
}
