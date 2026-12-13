import type { IncomingFile } from "./document-intake.port.ts";

/**
 * Ferramentas de fotografia no telemóvel/browser (2026-12-13). O domínio não conhece canvas nem zxing.
 */
export interface PhotoToolsPort {
  /**
   * Deixa a fotografia num formato que o servidor aceita: JPG/PNG até 20 MB passam como estão (resolução
   * intacta, o QR precisa dela); HEIC (Safari), WebP, etc. passam a JPG; acima de 20 MB, JPG reduzido.
   * Se o browser não conseguir abrir a imagem, devolve a mensagem exata.
   */
  prepare(file: IncomingFile): Promise<{ ok: true; file: IncomingFile } | { ok: false; message: string }>;
  /** Textos dos QR da fotografia, lidos localmente (sem rede). Lista vazia sem QR legível. */
  readQrs(file: IncomingFile): Promise<string[]>;
}
