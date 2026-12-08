import { useCallback, useEffect, useState } from "react";
import type { CategoryCatalog } from "../../domain/entities/category-catalog.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

/** Catálogo de categorias pelo use case; volta a ler quando o módulo avisa que algo mudou. */
export function useCategoryCatalog(): CategoryCatalog | null {
  const mod = useFinanceV2Module();
  const [catalog, setCatalog] = useState<CategoryCatalog | null>(null);
  const load = useCallback(async () => setCatalog(await mod.getCategoryCatalog.execute()), [mod]);
  useEffect(() => {
    void Promise.resolve().then(load);
    return mod.subscribe(() => void load());
  }, [mod, load]);
  return catalog;
}
