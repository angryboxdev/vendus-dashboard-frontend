import { useEffect, useMemo, useState } from "react";
import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { queuePosition, reviewIssues } from "../../domain/services/review.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { sortByUrgency } from "../../domain/entities/due-date.ts";
import { todayYmd } from "./format.ts";
import { useFinanceData } from "./use-finance-data.ts";

/**
 * Estado da revisão de uma fatura, partilhado pelas três opções: rascunho local (as novas leituras
 * não apagam o que o utilizador escreveu), problemas, posição na fila, confirmar e guardar.
 */
export function useReviewDraft(id: string | null) {
  const mod = useFinanceV2Module();
  const data = useFinanceData();
  const stored = data.invoices.find((i) => i.id === id) ?? null;
  const [draft, setDraft] = useState<FinanceInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (stored && draft?.id !== stored.id) {
      setDraft(stored);
      setError(null);
    }
  }, [stored, draft?.id]);

  // A fila segue a ordem de «Por rever»: urgentes (vencidas / a vencer em 7 dias) primeiro.
  const queueIds = useMemo(() => sortByUrgency(data.invoices.filter((i) => i.reviewStatus === "to_review"), todayYmd()).map((i) => i.id), [data.invoices]);
  const position = queuePosition(queueIds, id ?? "");
  const current = draft && draft.id === id ? draft : null;
  const issues = current ? reviewIssues(current) : [];
  const isConfirmed = stored?.reviewStatus === "confirmed";

  const update = (patch: Partial<FinanceInvoice>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  /** Descarta as edições locais (volta ao que está guardado). */
  const reset = () => {
    setDraft(stored);
    setError(null);
  };

  /** Confirma; devolve a seguinte da fila (null se não houver) ou `false` se falhou. */
  const confirm = async (): Promise<string | null | false> => {
    if (!current) return false;
    setBusy(true);
    setError(null);
    try {
      await mod.confirmInvoice.execute(current);
      return isConfirmed ? null : position.nextId;
    } catch (e) {
      setError(e instanceof InvoiceNotConfirmableError ? e.reasons.join(" · ") : "Não foi possível confirmar. Tente de novo.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!current) return;
    setBusy(true);
    await mod.saveInvoiceDraft.execute(current);
    setBusy(false);
  };

  return {
    ...data,
    stored,
    draft: current,
    update,
    reset,
    issues,
    blocking: issues.filter((i) => i.blocking),
    isConfirmed,
    showStock: !!data.settings?.sendInvoicesToStock && !!data.settings.stockModuleActive,
    position,
    queueIds,
    busy,
    error,
    confirm,
    save,
  };
}
