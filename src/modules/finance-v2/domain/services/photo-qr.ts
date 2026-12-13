/**
 * QR da AT lido no telemóvel antes de enviar a fotografia (2026-12-13). Só para mostrar logo o que foi
 * lido («QR lido ✓ 52,45 €») ou pedir outra fotografia — quem certifica é o servidor, que volta a ler.
 * Domínio puro: sem React, sem APIs do browser.
 */
export interface PhotoQrSummary {
  issuerNif: string;
  buyerNif: string | null;
  documentType: string;
  documentNumber: string;
  /** YYYY-MM-DD */
  issueDate: string;
  totalCents: number;
}

/** Tipos de documento que são faturas (os mesmos que o servidor aceita). */
export const FISCAL_INVOICE_TYPES = ["FT", "FS", "FR", "NC", "ND"] as const;

const cents = (v: string | undefined) => {
  if (!v || !/^-?\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
};

/** Lê um texto de QR da AT (campos «A:…*B:…»); null se não for um QR da AT completo. */
export function parsePhotoQr(text: string): PhotoQrSummary | null {
  const fields = new Map<string, string>();
  for (const part of text.split("*")) {
    const i = part.indexOf(":");
    if (i > 0) fields.set(part.slice(0, i), part.slice(i + 1));
  }
  const a = fields.get("A"), d = fields.get("D"), f = fields.get("F"), g = fields.get("G");
  const total = cents(fields.get("O"));
  if (!a || !/^\d{9}$/.test(a) || !d || !g || !f || !/^\d{8}$/.test(f) || total === null) return null;
  return {
    issuerNif: a,
    buyerNif: fields.get("B") ?? null,
    documentType: d,
    documentNumber: g,
    issueDate: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`,
    totalCents: total,
  };
}

export type PhotoCheck =
  /** QR da AT de uma fatura: pode enviar. */
  | { kind: "invoice_qr"; qr: PhotoQrSummary }
  /** QR da AT de um documento que não é fatura (pró-forma, guia, consulta de mesa…). */
  | { kind: "not_invoice"; qr: PhotoQrSummary }
  /** Sem QR da AT legível: melhor tirar outra; se enviar, é lida pela IA (a confirmar). */
  | { kind: "no_qr" };

/** De todos os QR da fotografia (pode haver promoções), o da AT decide. */
export function checkPhotoQrs(texts: string[]): PhotoCheck {
  const qrs = texts.map(parsePhotoQr).filter((q): q is PhotoQrSummary => q !== null);
  const invoice = qrs.find((q) => (FISCAL_INVOICE_TYPES as readonly string[]).includes(q.documentType));
  if (invoice) return { kind: "invoice_qr", qr: invoice };
  if (qrs[0]) return { kind: "not_invoice", qr: qrs[0] };
  return { kind: "no_qr" };
}
