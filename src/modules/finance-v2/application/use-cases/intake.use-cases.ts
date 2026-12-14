import { validateFiles, type ReceivedDocument } from "../../domain/entities/received-document.ts";
import type { CancelReadingPort, ListReceivedDocumentsPort, ReadWithAiPort, RetryReadingPort, StartManualEntryPort, SubmitDocumentsPort, SubmitDocumentsResult } from "../../domain/ports/in/finance.ports.ts";
import type { DocumentIntakePort, IncomingFile } from "../../domain/ports/out/document-intake.port.ts";

export class SubmitDocumentsUseCase implements SubmitDocumentsPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }

  async execute(files: IncomingFile[], channel: "upload" | "photo" = "upload"): Promise<SubmitDocumentsResult> {
    const { accepted, rejected, tooMany } = validateFiles(files);
    const toSend = accepted.map((i) => files[i]!);
    const sent = toSend.length > 0 ? await this.intake.submit(toSend, channel) : { accepted: [], rejected: [] };
    return { submitted: sent.accepted, rejected: [...rejected, ...sent.rejected], truncated: tooMany };
  }
}

export class ListReceivedDocumentsUseCase implements ListReceivedDocumentsPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }

  execute(): Promise<ReceivedDocument[]> {
    return this.intake.list();
  }
}

/** «Cancelar» um documento da fila (2026-12-14): ex.: uma fotografia que não é fatura, enviada sem querer. */
export class CancelReadingUseCase implements CancelReadingPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }

  execute(documentId: string): Promise<void> {
    return this.intake.cancel(documentId);
  }
}

export class RetryReadingUseCase implements RetryReadingPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }

  execute(documentId: string): Promise<void> {
    return this.intake.retry(documentId);
  }
}

export class StartManualEntryUseCase implements StartManualEntryPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }

  execute(documentId: string): Promise<string> {
    return this.intake.startManualEntry(documentId);
  }
}

/** «É fatura — ler com IA» (decisão B, 2026-12-05). */
export class ReadWithAiUseCase implements ReadWithAiPort {
  private readonly intake: DocumentIntakePort;
  constructor(intake: DocumentIntakePort) {
    this.intake = intake;
  }
  execute(documentId: string): Promise<void> {
    return this.intake.readWithAi(documentId);
  }
}
