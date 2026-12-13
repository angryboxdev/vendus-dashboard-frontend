import { checkPhotoQrs } from "../../domain/services/photo-qr.ts";
import type { CheckPhotoPort, CheckPhotoResult } from "../../domain/ports/in/finance.ports.ts";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import type { PhotoToolsPort } from "../../domain/ports/out/photo-tools.port.ts";

/**
 * Antes de enviar uma fotografia (2026-12-13): formato que o servidor aceita e o QR da AT lido no
 * telemóvel, para mostrar logo o que foi lido ou pedir outra fotografia. Uma falha a ler o QR nunca
 * impede o envio (conta como «sem QR»).
 */
export class CheckPhotoUseCase implements CheckPhotoPort {
  private readonly tools: PhotoToolsPort;
  constructor(tools: PhotoToolsPort) {
    this.tools = tools;
  }

  async execute(file: IncomingFile): Promise<CheckPhotoResult> {
    const prepared = await this.tools.prepare(file);
    if (!prepared.ok) return prepared;
    const texts = await this.tools.readQrs(prepared.file).catch(() => [] as string[]);
    return { ok: true, file: prepared.file, check: checkPhotoQrs(texts) };
  }
}
