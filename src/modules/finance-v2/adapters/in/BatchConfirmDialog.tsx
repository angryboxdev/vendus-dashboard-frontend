import { useEffect, useState } from "react";
import { Button, Dialog, Skeleton } from "../../../../components/ui/index.ts";
import type { Category } from "../../domain/entities/invoice.ts";
import { BATCH_EXCLUSION_LABEL, categoryBreakdown } from "../../domain/services/batch-confirm.ts";
import type { BatchPrepared } from "../../domain/ports/in/finance.ports.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { eur } from "./format.ts";

/**
 * «Rever todas» (antes «Confirmar as prontas», 2026-12-06; 2026-12-10 mostra porque ficam as outras): prepara o lote (sugere as categorias das linhas e revê), mostra
 * o que vai ser confirmado — com a repartição por categoria de cada fatura. «Confirmar» entrega o lote
 * a `useBatchRun` (segundo plano) e fecha. As outras ficam em «Por rever».
 */
export function BatchConfirmDialog({ pendingLines, categories, onClose, onConfirm }: { pendingLines: ReadonlySet<string>; categories: readonly Category[]; onClose: () => void; onConfirm: (ids: string[]) => void }) {
  const mod = useFinanceV2Module();
  const [prepared, setPrepared] = useState<BatchPrepared | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    mod.batchConfirm
      .prepare(pendingLines)
      .then((p) => alive && setPrepared(p))
      .catch(() => alive && setError("Não foi possível preparar o lote. Tente de novo."));
    return () => {
      alive = false;
    };
    // Prepara uma vez, ao abrir (as faturas pendentes são as desse momento).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod]);

  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "—";
  const ready = prepared?.ready ?? [];
  const total = ready.reduce((s, i) => s + i.totalCents, 0);

  return (
    <Dialog
      open
      size="md"
      title="Rever todas"
      description="Confirma de uma vez só as 100% prontas: lidas sem IA (QR da AT ou modelo do fornecedor, ao cêntimo), de fornecedores conhecidos, com todas as linhas classificadas e sem avisos. As outras ficam em «Por rever»."
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          {/* Confirma em segundo plano: a janela fecha logo e a lista atualiza-se sozinha. */}
          <Button variant="primary" onClick={() => onConfirm(ready.map((i) => i.id))} disabled={!prepared || ready.length === 0}>
            {ready.length > 0 ? `Confirmar ${ready.length === 1 ? "1 fatura" : `as ${ready.length}`}` : "Confirmar"}
          </Button>
        </>
      }
    >
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      {!prepared && !error && (
        <div className="space-y-2" aria-label="A preparar">
          <p className="text-xs text-ink-secondary">A sugerir as categorias das linhas…</p>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      )}
      {prepared && ready.length === 0 && <p className="text-sm text-ink-secondary">Nenhuma está 100% pronta para confirmar sem rever. Abra-as uma a uma.</p>}
      {prepared && ready.length > 0 && (
        <div className="space-y-2">
          <ul className="max-h-80 divide-y divide-line-subtle overflow-y-auto rounded-xl border border-line-subtle">
            {ready.map((i) => (
              <li key={i.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-2 px-3 py-2 text-sm">
                <span className="tabular-nums text-ink-muted">{i.entryNumber ?? "—"}</span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-navy-900">{i.supplier.name}</span>
                  <span className="block text-xs text-ink-secondary">{categoryBreakdown(i).map((b) => `${name(b.categoryId)} ${eur(b.cents)}`).join(" · ")}</span>
                </span>
                <span className="text-right font-semibold tabular-nums text-navy-900">{eur(i.totalCents)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-xs text-ink-secondary">
            <span>{prepared.heldBack > 0 ? `${prepared.heldBack} ficam para rever` : "Todas as por rever estão prontas"}</span>
            <span className="font-semibold tabular-nums text-navy-900">Total {eur(total)}</span>
          </p>
        </div>
      )}
      {prepared && prepared.heldBackReasons.length > 0 && (
        <div className="mt-3 rounded-xl border border-line-subtle px-3 py-2">
          <p className="text-xs font-semibold text-navy-900">Ficam para rever uma a uma</p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-secondary">
            {prepared.heldBackReasons.map((r) => (
              <li key={r.reason} className="flex justify-between gap-3">
                <span>{BATCH_EXCLUSION_LABEL[r.reason]}</span>
                <span className="tabular-nums">{r.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
