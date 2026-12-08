import type { IdentityAttachment, IdentityImportResult, SuggestedField } from "../entities/identity-import.ts";
import { countryName } from "./person-fields.service.ts";

/** Campos do formulário que a importação preenche, pela ordem em que aparecem. */
export const IMPORTED_FIELDS: SuggestedField[] = ["firstName", "lastName", "nif", "birthDate", "gender", "nationality", "idCardNumber", "niss"];

/** Valor do servidor → valor do formulário (género por extenso, nacionalidade pelo nome do país). */
export function toFormValue(field: SuggestedField, value: string): string {
  if (field === "gender") return value === "F" ? "Feminino" : value === "M" ? "Masculino" : value;
  if (field === "nationality") return countryName(value);
  return value;
}

/**
 * Aplica o resultado da leitura ao formulário: cada campo encontrado substitui
 * o que lá estava (importar é uma ação explícita); os restantes ficam como
 * estão. Devolve também quais os campos preenchidos, para os assinalar.
 */
export function applyImport(form: Record<string, string>, result: IdentityImportResult): { form: Record<string, string>; filled: SuggestedField[] } {
  const next = { ...form };
  const filled: SuggestedField[] = [];
  for (const f of IMPORTED_FIELDS) {
    const v = result.suggested[f];
    if (!v) continue;
    next[f] = toFormValue(f, v);
    filled.push(f);
  }
  return { form: next, filled };
}

/**
 * Documentos a guardar na ficha: um por tipo reconhecido (a ficha tem um
 * documento atual por categoria), com todos os ficheiros desse tipo — frente
 * e verso em fotos separadas — e a validade lida (a mais tardia, se diferirem).
 * Documentos não reconhecidos não vão (não há categoria).
 */
export function attachmentsFrom(result: IdentityImportResult): IdentityAttachment[] {
  const out: IdentityAttachment[] = [];
  for (const d of result.documents) {
    if (!d.kind) continue;
    const a = out.find((x) => x.kind === d.kind);
    if (!a) {
      out.push({ fileIndexes: [d.fileIndex], kind: d.kind, expiresAt: d.fields.expiryDate, save: true });
      continue;
    }
    if (!a.fileIndexes.includes(d.fileIndex)) a.fileIndexes.push(d.fileIndex);
    if (d.fields.expiryDate && (!a.expiresAt || d.fields.expiryDate > a.expiresAt)) a.expiresAt = d.fields.expiryDate;
  }
  return out;
}

/** «2031-01-01» → «01/01/2031». */
export const ddmmyyyy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
