import { CatalogValidationError, type CategoryCatalog, type CategoryGroupDraft, type SubcategoryDraft } from "../../domain/entities/category-catalog.ts";
import type { GetCategoryCatalogPort, RemoveSubcategoryPort, SaveCategoryGroupPort, SaveSubcategoryPort } from "../../domain/ports/in/finance.ports.ts";
import type { CategoryCatalogPort } from "../../domain/ports/out/category-catalog.port.ts";
import { groupProblems, removalOutcome, subcategoryProblems } from "../../domain/services/category-rules.ts";

export class GetCategoryCatalogUseCase implements GetCategoryCatalogPort {
  private readonly catalog: CategoryCatalogPort;
  constructor(catalog: CategoryCatalogPort) {
    this.catalog = catalog;
  }
  execute(): Promise<CategoryCatalog> {
    return this.catalog.get();
  }
}

export class SaveCategoryGroupUseCase implements SaveCategoryGroupPort {
  private readonly catalog: CategoryCatalogPort;
  constructor(catalog: CategoryCatalogPort) {
    this.catalog = catalog;
  }
  /** Recusa (CatalogValidationError) com as razões; devolve o id gravado. */
  async execute(draft: CategoryGroupDraft): Promise<string> {
    const problems = groupProblems(draft, await this.catalog.get());
    if (problems.length) throw new CatalogValidationError(problems);
    const id = draft.id ?? this.catalog.newId("grp");
    await this.catalog.saveGroup({ ...draft, id, name: draft.name.trim() });
    return id;
  }
}

export class SaveSubcategoryUseCase implements SaveSubcategoryPort {
  private readonly catalog: CategoryCatalogPort;
  constructor(catalog: CategoryCatalogPort) {
    this.catalog = catalog;
  }
  async execute(draft: SubcategoryDraft): Promise<string> {
    const problems = subcategoryProblems(draft, await this.catalog.get());
    if (problems.length) throw new CatalogValidationError(problems);
    const id = draft.id ?? this.catalog.newId("sub");
    await this.catalog.saveSubcategory({ ...draft, id, name: draft.name.trim() });
    return id;
  }
}

export class RemoveSubcategoryUseCase implements RemoveSubcategoryPort {
  private readonly catalog: CategoryCatalogPort;
  constructor(catalog: CategoryCatalogPort) {
    this.catalog = catalog;
  }
  /** Apaga se não estiver em uso; senão desativa (as faturas antigas mantêm-na). */
  async execute(id: string): Promise<"deleted" | "deactivated"> {
    const current = await this.catalog.get();
    const sub = current.subcategories.find((s) => s.id === id);
    if (!sub) return "deleted";
    if (removalOutcome(id, current) === "delete") {
      await this.catalog.deleteSubcategory(id);
      return "deleted";
    }
    await this.catalog.saveSubcategory({ ...sub, active: false });
    return "deactivated";
  }
}
