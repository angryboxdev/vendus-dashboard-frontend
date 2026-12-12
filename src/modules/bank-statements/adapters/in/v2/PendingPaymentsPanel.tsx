import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../../../../../components/ui/index.ts";
import { useBankStatementsModule } from "../../../bank-statements.module.tsx";
import type { PendingBankConfirmationDTO } from "../../../domain/entities/bank-statement.ts";
import { dmyIso, eurC } from "./paths.ts";

/** Chave do pedido — invalidada depois de importar um extrato e depois de confirmar. */
export const PENDING_BANK_CONFIRMATIONS_KEY = ["pending-bank-confirmations"] as const;

/**
 * F4 do Financeiro interligado (D3/D4), no topo dos Bancos: faturas pagas à mão pela conta da empresa
 * que o extrato já pode confirmar («Confirmar» = conciliar, 1 clique, nunca sozinho) ou que o extrato
 * já cobre sem o movimento (rever). Só aparece quando há alguma coisa para fazer; as que ainda esperam
 * pelo extrato não aparecem aqui.
 */
export function PendingPaymentsPanel() {
  const { api } = useBankStatementsModule();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { data = [] } = useQuery({ queryKey: PENDING_BANK_CONFIRMATIONS_KEY, queryFn: () => api.pendingBankConfirmations() });
  const confirm = useMutation({
    mutationFn: (p: PendingBankConfirmationDTO) => {
      const s = p.suggestions[0]!;
      return api.reconcileMovement(s.movementId, [{ entityType: "invoice", entityId: p.invoiceId, allocatedAmountCents: s.amountCents, supplierId: p.supplierId }]);
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PENDING_BANK_CONFIRMATIONS_KEY });
      void qc.invalidateQueries({ queryKey: ["bank-calendar"] });
      void qc.invalidateQueries({ queryKey: ["bank-statements"] });
    },
    onError: (e: Error) => setError(e.message),
  });

  const found = data.filter((p) => p.state === "movement_found" && p.suggestions.length > 0);
  const missing = data.filter((p) => p.state === "no_movement_in_statement");
  if (found.length === 0 && missing.length === 0) return null;

  return (
    <section className="fv2-card p-4 text-sm" aria-label="Pagamentos a confirmar no banco">
      <p className="font-semibold text-navy-900">Pagamentos a confirmar no banco</p>
      <p className="mt-0.5 text-xs text-ink-secondary">Faturas marcadas pagas à mão pela conta da empresa. Confirmar concilia o movimento com a fatura.</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">Não foi possível confirmar: {error}</p>}
      <ul className="mt-2 divide-y divide-line-subtle rounded-xl border border-line-subtle">
        {found.map((p) => {
          const s = p.suggestions[0]!;
          return (
            <li key={p.invoiceId} className="grid grid-cols-1 items-center sm:grid-cols-[minmax(0,1.4fr)_110px_minmax(0,1.6fr)_120px] sm:divide-x sm:divide-line-subtle/70">
              <span className="min-w-0 px-3 py-2">
                <span className="block truncate font-medium text-ink">{p.supplierName}</span>
                <span className="block truncate text-xs text-ink-secondary">{p.invoiceNumber} · paga a {dmyIso(p.paidAt)}</span>
              </span>
              <span className="px-3 py-2 text-right font-semibold tabular-nums text-ink">{eurC(p.openCents)}</span>
              <span className="min-w-0 px-3 py-2">
                <span className="block truncate text-ink" title={s.description}>{dmyIso(s.date)} · {s.description}</span>
                {s.tier === 3 && <span className="block text-xs text-amber-700">Só o valor coincide: confira na conciliação do mês</span>}
              </span>
              <span className="flex justify-center px-2 py-2">
                {s.tier === 3 ? (
                  <span className="text-xs text-ink-muted">Rever à mão</span>
                ) : (
                  <Button size="sm" variant="primary" loading={confirm.isPending && confirm.variables?.invoiceId === p.invoiceId} disabled={confirm.isPending} onClick={() => confirm.mutate(p)}>
                    Confirmar
                  </Button>
                )}
              </span>
            </li>
          );
        })}
        {missing.map((p) => (
          <li key={p.invoiceId} className="grid grid-cols-1 items-center sm:grid-cols-[minmax(0,1.4fr)_110px_minmax(0,1.6fr)_120px] sm:divide-x sm:divide-line-subtle/70">
            <span className="min-w-0 px-3 py-2">
              <span className="block truncate font-medium text-ink">{p.supplierName}</span>
              <span className="block truncate text-xs text-ink-secondary">{p.invoiceNumber} · paga a {dmyIso(p.paidAt)}</span>
            </span>
            <span className="px-3 py-2 text-right font-semibold tabular-nums text-ink">{eurC(p.openCents)}</span>
            <span className="px-3 py-2 text-red-700 sm:col-span-2">O extrato já cobre este pagamento e não tem o movimento: confirme se saiu mesmo da conta da empresa.</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
