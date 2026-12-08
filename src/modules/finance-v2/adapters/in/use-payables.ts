import { useCallback, useEffect, useState } from "react";
import type { PayablesView } from "../../domain/ports/in/finance.ports.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

/** «A pagar» pelo use case; volta a ler quando o módulo avisa que algo mudou. */
export function usePayables(): PayablesView | null {
  const mod = useFinanceV2Module();
  const [view, setView] = useState<PayablesView | null>(null);
  const load = useCallback(async () => setView(await mod.listPayables.execute()), [mod]);
  useEffect(() => {
    void Promise.resolve().then(load);
    return mod.subscribe(() => void load());
  }, [mod, load]);
  return view;
}
