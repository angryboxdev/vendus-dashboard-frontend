/**
 * Catálogo de categorias (Configurações › Categorias, Q25 do grilling de 2026-12-01).
 * Categoria = grupo (ex.: «Custo das vendas»), Subcategoria = o que se escolhe na fatura.
 * O ponto de partida vem do modelo do ramo (ADR-0046); o cliente ajusta.
 */

/** Quanto do IVA da subcategoria é dedutível. As regras concretas são para validar com o contabilista. */
export type VatDeductibility = { kind: "full" } | { kind: "partial"; percent: number } | { kind: "none" };

export interface CategoryGroup {
  id: string;
  name: string;
  /** Linha da DRE onde os gastos desta categoria aparecem (lista do modelo do ramo). */
  dreLine: string;
}

export interface Subcategory {
  id: string;
  groupId: string;
  name: string;
  vat: VatDeductibility;
  /** Sugestão «Isto entra no stock?» na revisão (só com o Stock ativo). */
  stockByDefault: boolean;
  /** Desativada: deixa de aparecer nas faturas novas; as antigas mantêm-na. */
  active: boolean;
}

export interface CategoryCatalog {
  /** Modelo de origem (ex.: «Restauração»). */
  modelName: string;
  /** Linhas da DRE disponíveis (do modelo do ramo). */
  dreLines: string[];
  groups: CategoryGroup[];
  subcategories: Subcategory[];
  /** Quantas faturas (ou linhas) usam cada subcategoria. */
  usage: Record<string, number>;
}

/** Rascunho do formulário: `id: null` = nova. */
export type CategoryGroupDraft = Omit<CategoryGroup, "id"> & { id: string | null };
export type SubcategoryDraft = Omit<Subcategory, "id"> & { id: string | null };

export class CatalogValidationError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`Não foi possível guardar: ${reasons.join("; ")}`);
    this.name = "CatalogValidationError";
    this.reasons = reasons;
  }
}
