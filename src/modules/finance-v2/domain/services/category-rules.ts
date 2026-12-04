import type { CategoryCatalog, CategoryGroupDraft, SubcategoryDraft, VatDeductibility } from "../entities/category-catalog.ts";
import type { Category } from "../entities/invoice.ts";

const norm = (s: string) => s.trim().toLocaleLowerCase("pt-PT");

/** Problemas que impedem guardar uma categoria (vazio = pode guardar). */
export function groupProblems(draft: CategoryGroupDraft, catalog: CategoryCatalog): string[] {
  const out: string[] = [];
  if (!draft.name.trim()) out.push("Falta o nome da categoria.");
  else if (catalog.groups.some((g) => g.id !== draft.id && norm(g.name) === norm(draft.name))) out.push("Já existe uma categoria com este nome.");
  if (!catalog.dreLines.includes(draft.dreLine)) out.push("Escolha a linha da DRE.");
  return out;
}

/** Problemas que impedem guardar uma subcategoria (vazio = pode guardar). */
export function subcategoryProblems(draft: SubcategoryDraft, catalog: CategoryCatalog): string[] {
  const out: string[] = [];
  if (!catalog.groups.some((g) => g.id === draft.groupId)) out.push("Escolha a categoria.");
  if (!draft.name.trim()) out.push("Falta o nome da subcategoria.");
  else if (catalog.subcategories.some((s) => s.id !== draft.id && s.groupId === draft.groupId && norm(s.name) === norm(draft.name)))
    out.push("Já existe uma subcategoria com este nome nesta categoria.");
  if (draft.vat.kind === "partial" && !(Number.isInteger(draft.vat.percent) && draft.vat.percent >= 1 && draft.vat.percent <= 99))
    out.push("A percentagem dedutível tem de ser um número inteiro entre 1 e 99.");
  return out;
}

/**
 * Remover uma subcategoria: só se apaga se nenhuma fatura a usar; caso contrário desativa-se
 * (as faturas antigas mantêm a classificação, as novas deixam de a ver).
 */
export function removalOutcome(subcategoryId: string, catalog: CategoryCatalog): "delete" | "deactivate" {
  return (catalog.usage[subcategoryId] ?? 0) > 0 ? "deactivate" : "delete";
}

/** O que a fatura vê: só subcategorias ativas, com o nome da categoria. */
export function invoiceCategories(catalog: CategoryCatalog): Category[] {
  const groupName = new Map(catalog.groups.map((g) => [g.id, g.name]));
  return catalog.subcategories
    .filter((s) => s.active)
    .map((s) => ({ id: s.id, name: s.name, group: groupName.get(s.groupId) ?? "Outros", stockByDefault: s.stockByDefault }));
}

export function vatLabel(vat: VatDeductibility): string {
  if (vat.kind === "full") return "IVA dedutível";
  if (vat.kind === "none") return "IVA não dedutível";
  return `IVA dedutível a ${vat.percent}%`;
}
