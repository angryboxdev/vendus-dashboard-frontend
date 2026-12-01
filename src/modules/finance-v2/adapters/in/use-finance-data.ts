import { useCallback, useEffect, useState } from "react";
import type { Category, FinanceInvoice, Supplier } from "../../domain/entities/invoice.ts";
import type { ReceivedDocument } from "../../domain/entities/received-document.ts";
import type { FinanceSettings } from "../../domain/ports/out/finance-settings.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

export interface FinanceData {
  invoices: FinanceInvoice[];
  documents: ReceivedDocument[];
  categories: Category[];
  suppliers: Supplier[];
  settings: FinanceSettings | null;
  loading: boolean;
}

/** Lê tudo pelos use cases e volta a ler quando o módulo avisa que algo mudou. */
export function useFinanceData(): FinanceData {
  const mod = useFinanceV2Module();
  const [data, setData] = useState<FinanceData>({ invoices: [], documents: [], categories: [], suppliers: [], settings: null, loading: true });

  const load = useCallback(async () => {
    const [invoices, documents, ref, settings] = await Promise.all([
      mod.listInvoices.execute(),
      mod.listReceivedDocuments.execute(),
      mod.listReferenceData.execute(),
      mod.getSettings.execute(),
    ]);
    setData({ invoices, documents, categories: ref.categories, suppliers: ref.suppliers, settings, loading: false });
  }, [mod]);

  useEffect(() => {
    // Primeira leitura fora do corpo do efeito (o estado só muda quando os dados chegam).
    void Promise.resolve().then(load);
    return mod.subscribe(() => void load());
  }, [mod, load]);

  return data;
}
