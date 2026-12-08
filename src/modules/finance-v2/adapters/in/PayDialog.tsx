import { useMemo, useState } from "react";
import { Button, Dialog, FIELD, LABEL, SlideSwitch } from "../../../../components/ui/index.ts";
import { PayablesValidationError } from "../../domain/entities/obligation.ts";
import type { PaymentMethod } from "../../domain/entities/payment-state.ts";
import { planBatchPayment, type BatchPaymentCommand } from "../../domain/services/batch-payment.ts";
import { supplierKeyOf, type PayableItem } from "../../domain/services/payables.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { centsToInput, eur, parseEuro } from "./format.ts";

/** Colunas fixas das linhas do diálogo (alinhadas). */
const ROW = "grid grid-cols-[minmax(0,1fr)_120px_132px] items-center gap-3";

/**
 * «Registar pagamento» de uma ou várias linhas de «A pagar» (Q7, Q11–Q13): valor parcial, notas de
 * crédito do mesmo fornecedor (paga-se o líquido), meio obrigatório e uma ou várias transferências.
 */
export function PayDialog({ lines, allItems, today, onClose }: { lines: PayableItem[]; allItems: PayableItem[]; today: string; onClose: () => void }) {
  const mod = useFinanceV2Module();
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.key, centsToInput(l.openCents)])));
  const [method, setMethod] = useState<PaymentMethod>("company_account");
  const [date, setDate] = useState(today);
  const suppliers = useMemo(() => new Set(lines.map(supplierKeyOf)), [lines]);
  const sameSupplier = suppliers.size === 1;
  const [mode, setMode] = useState<"single" | "each">(sameSupplier ? "single" : "each");
  const credits = useMemo(
    () => (sameSupplier && lines.some((l) => l.kind === "invoice") ? allItems.filter((i) => i.kind === "credit_note" && i.openCents > 0 && suppliers.has(supplierKeyOf(i))) : []),
    [allItems, lines, sameSupplier, suppliers],
  );
  const [creditIds, setCreditIds] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);

  const command: BatchPaymentCommand = {
    lines: lines.map((l) => ({ kind: l.kind as "invoice" | "occurrence" | "commitment", sourceId: l.sourceId, amountCents: parseEuro(amounts[l.key] ?? "") ?? NaN })),
    creditNoteIds: creditIds,
    method,
    date,
    mode: lines.length > 1 && method === "company_account" ? mode : "each",
  };
  const preview = planBatchPayment(allItems, command);

  const submit = async () => {
    try {
      await mod.registerBatchPayment.execute(command);
      onClose();
    } catch (e) {
      if (e instanceof PayablesValidationError) setProblems(e.reasons);
      else throw e;
    }
  };

  return (
    <Dialog
      open
      title={lines.length === 1 ? "Registar pagamento" : `Registar pagamento de ${lines.length} documentos`}
      description="O extrato bancário confirma o pagamento quando o movimento aparecer."
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void submit()}>Registar pagamento</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <div className={`${ROW} border-b border-line-subtle pb-1 text-[11px] font-medium uppercase tracking-wide text-ink-muted`}>
            <span>Documento</span>
            <span className="text-right">Em falta</span>
            <span className="text-right">A pagar</span>
          </div>
          {lines.map((l) => (
            <div key={l.key} className={`${ROW} border-b border-line-subtle py-2`}>
              <span className="min-w-0">
                <span className="block truncate text-sm text-navy-900">{l.payeeName}</span>
                <span className="block truncate text-xs text-ink-muted">{l.reference}</span>
              </span>
              <span className="text-right text-sm tabular-nums text-ink-secondary">{eur(l.openCents)}</span>
              <input
                aria-label={`Valor a pagar de ${l.reference}`}
                inputMode="decimal"
                className={`${FIELD} w-full text-right tabular-nums`}
                value={amounts[l.key]}
                onChange={(e) => setAmounts({ ...amounts, [l.key]: e.target.value })}
              />
            </div>
          ))}
        </div>

        {credits.length > 0 && (
          <fieldset>
            <legend className={LABEL}>Notas de crédito deste fornecedor (paga-se o líquido)</legend>
            {credits.map((c) => (
              <label key={c.key} className={`${ROW} cursor-pointer py-1 text-sm`}>
                <span className="flex min-w-0 items-center gap-2">
                  <input type="checkbox" checked={creditIds.includes(c.sourceId)} onChange={(e) => setCreditIds(e.target.checked ? [...creditIds, c.sourceId] : creditIds.filter((x) => x !== c.sourceId))} />
                  <span className="truncate text-navy-900">{c.reference}</span>
                </span>
                <span className="text-right tabular-nums text-emerald-700">− {eur(c.openCents)}</span>
                <span />
              </label>
            ))}
          </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
          <div>
            <p className={LABEL}>Meio</p>
            <SlideSwitch<PaymentMethod>
              label="Meio de pagamento"
              itemWidthClass="w-40"
              value={method}
              onChange={setMethod}
              options={[
                { key: "company_account", label: "Conta da empresa" },
                { key: "off_bank", label: "Fora do banco" },
              ]}
            />
          </div>
          <div>
            <label className={LABEL} htmlFor="pay-date">Data</label>
            <input id="pay-date" type="date" className={`${FIELD} w-full`} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        {lines.length > 1 && method === "company_account" && (
          <div>
            <p className={LABEL}>Transferências</p>
            <SlideSwitch<"single" | "each">
              label="Transferências"
              itemWidthClass="w-40"
              value={sameSupplier ? mode : "each"}
              onChange={(v) => sameSupplier && setMode(v)}
              options={[
                { key: "single", label: "Uma para tudo" },
                { key: "each", label: "Uma por documento" },
              ]}
            />
            {!sameSupplier && <p className="mt-1 text-xs text-ink-muted">Fornecedores diferentes: uma transferência por documento.</p>}
          </div>
        )}

        {preview.ok && (
          <dl className="rounded-2xl bg-navy-900/[0.04] px-4 py-3 text-sm">
            <div className={ROW}>
              <dt className="text-ink-secondary">Soma</dt>
              <span />
              <dd className="text-right tabular-nums text-navy-900">{eur(preview.plan.grossCents)}</dd>
            </div>
            {preview.plan.creditCents > 0 && (
              <div className={ROW}>
                <dt className="text-ink-secondary">Notas de crédito</dt>
                <span />
                <dd className="text-right tabular-nums text-emerald-700">− {eur(preview.plan.creditCents)}</dd>
              </div>
            )}
            <div className={`${ROW} mt-1 border-t border-line-subtle pt-1`}>
              <dt className="font-semibold text-navy-900">{preview.plan.netCents === 0 ? "Fica compensado" : "Sai do banco"}</dt>
              <span />
              <dd className="text-right font-semibold tabular-nums text-navy-900">{eur(preview.plan.netCents)}</dd>
            </div>
          </dl>
        )}
        {(problems.length > 0 || !preview.ok) && (
          <ul role="alert" className="space-y-0.5 text-sm text-red-700">
            {(problems.length ? problems : preview.ok ? [] : preview.problems).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
