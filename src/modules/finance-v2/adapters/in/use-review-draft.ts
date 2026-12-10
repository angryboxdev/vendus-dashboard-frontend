import { useEffect, useMemo, useRef, useState } from "react";
import { InvoiceNotConfirmableError, StockReviewRemovalRequiredError } from "../../domain/entities/errors.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { hasLinesToCategorize, mergeSuggestedCategories, queuePosition, reviewIssues, sortByArrival } from "../../domain/services/review.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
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

  // Linhas sem categoria (ex.: rascunhos antigos): o servidor sugere ao abrir; uma vez por fatura. As
  // sugestões só entram nas linhas que continuam vazias — nada do que o utilizador escolheu muda.
  const suggested = useRef(new Set<string>());
  const draftId = draft?.id ?? null;
  const needsSuggestions = !!draft && hasLinesToCategorize(draft);
  useEffect(() => {
    if (!draftId || !needsSuggestions || suggested.current.has(draftId)) return;
    suggested.current.add(draftId);
    void mod.suggestCategories.execute(draftId).then((suggestions) => {
      if (suggestions.length) setDraft((d) => (d && d.id === draftId ? mergeSuggestedCategories(d, suggestions) : d));
    });
  }, [draftId, needsSuggestions, mod]);

  // A fila segue a ordem de «Por rever»: urgentes (vencidas / a vencer em 7 dias) primeiro.
  const queueIds = useMemo(() => sortByArrival(data.invoices.filter((i) => i.reviewStatus === "to_review")).map((i) => i.id), [data.invoices]);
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
      // O motivo do servidor (ex.: valores que não fecham, documento já registado) — nunca escondê-lo.
      setError(e instanceof InvoiceNotConfirmableError ? e.reasons.join(" · ") : e instanceof Error && e.message ? `Não foi possível confirmar: ${e.message}` : "Não foi possível confirmar. Tente de novo.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  /**
   * Apaga esta fatura por rever (ex.: carregada duas vezes). Devolve a seguinte da fila (null se não
   * houver), `"stock"` se o servidor pedir para apagar também a compra no Stock, ou `false` se falhou.
   */
  const remove = async (reason: string | null, confirmRemoveStockReview = false): Promise<string | null | false | "stock"> => {
    if (!current) return false;
    const next = position.nextId;
    setBusy(true);
    setError(null);
    try {
      await mod.deleteDraftInvoice.execute(current.id, { reason, confirmRemoveStockReview });
      return next;
    } catch (e) {
      if (e instanceof StockReviewRemovalRequiredError) return "stock";
      throw e;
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
    remove,
    /** A outra fatura de que esta é (possível) duplicada, se estiver carregada. */
    duplicatePartner: current ? (data.invoices.find((i) => i.id === (current.duplicateOf ?? current.possibleDuplicateOf)) ?? null) : null,
  };
}
