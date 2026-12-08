import { useState } from "react";
import { Button, Dialog, FIELD, LABEL } from "../../../../components/ui/index.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { eur } from "./format.ts";

/**
 * «Apagar» uma fatura por rever (2026-12-06): a mesma carregada duas vezes, um documento que não é
 * uma fatura da empresa… Apaga a fatura, as linhas e o ficheiro; o motivo fica no histórico. Se a
 * compra já estiver no Stock, o servidor pede uma segunda confirmação (passo «stock»).
 */
export function DeleteDraftDialog({
  draft,
  onClose,
  onDelete,
}: {
  draft: FinanceInvoice;
  onClose: () => void;
  /** Devolve "stock" quando é preciso confirmar também a compra por rever no Stock. */
  onDelete: (reason: string | null, confirmRemoveStockReview: boolean) => Promise<"stock" | "done">;
}) {
  const repeated = !!draft.duplicateOf || !!draft.possibleDuplicateOf;
  const [reason, setReason] = useState(repeated ? "Fatura repetida" : "");
  const [stockStep, setStockStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await onDelete(reason.trim() || null, stockStep);
      if (r === "stock") setStockStep(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Não foi possível apagar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };

  const what = [draft.entryNumber != null ? `Nº ${draft.entryNumber}` : null, draft.supplier.name || null, draft.number || null, draft.totalCents ? eur(draft.totalCents) : null].filter(Boolean).join(" · ");
  return (
    <Dialog
      open
      title={stockStep ? "Apagar também no Stock?" : "Apagar esta fatura?"}
      description={
        stockStep
          ? "Esta compra já está por rever no Stock. Apagar a fatura apaga também essa revisão de stock."
          : "Apaga a fatura, as linhas e o documento anexado. Não se pode desfazer; quem apagou e o motivo ficam registados na auditoria."
      }
      onClose={busy ? () => {} : onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button variant="danger" onClick={() => void run()} loading={busy}>{stockStep ? "Apagar as duas" : "Apagar"}</Button>
        </>
      }
    >
      <div className="space-y-3">
        {what && <p className="text-sm font-medium text-navy-900">{what}</p>}
        {!stockStep && (
          <label className="block">
            <span className={LABEL}>Motivo (opcional)</span>
            <input className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: não é desta empresa" maxLength={200} />
          </label>
        )}
        {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
