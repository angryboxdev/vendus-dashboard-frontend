import type { CategoryCatalog, CategoryGroup, Subcategory } from "../../entities/category-catalog.ts";

/** Catálogo de categorias da empresa (Configurações › Categorias). */
export interface CategoryCatalogPort {
  get(): Promise<CategoryCatalog>;
  saveGroup(group: CategoryGroup): Promise<void>;
  saveSubcategory(subcategory: Subcategory): Promise<void>;
  /** Só chamado pelo use case quando nenhuma fatura usa a subcategoria. */
  deleteSubcategory(id: string): Promise<void>;
  /** Novo id para uma categoria/subcategoria criada agora. */
  newId(prefix: "grp" | "sub"): string;
}
