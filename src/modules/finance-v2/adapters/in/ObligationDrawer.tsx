import { useState, type ReactNode } from "react";
import { Button, Drawer, FIELD, LABEL } from "../../../../components/ui/index.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { PayablesValidationError, type Obligation } from "../../domain/entities/obligation.ts";
import type { PayableItem } from "../../domain/services/payables.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { dmy, eur } from "./format.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";

/** Linha «rótulo | valor» com colunas fixas (alinhadas). */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 border-b border-line-subtle py-2 text-sm">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="text-navy-900">{children}</dd>
    </div>
  );
}

/**
 * Painel de uma ocorrência ou compromisso (Q17): resumo, sugestões de fatura e ações. A página
 * Recorrências ainda não existe no protótipo (terá o seu grilling) — a ligação fica desativada.
 */
export function ObligationDrawer({ obligation, item, invoices, onPay, onClose }: { obligation: Obligation; item: PayableItem | undefined; invoices: FinanceInvoice[]; onPay: () => void; onClose: () => void }) {
  const mod = useFinanceV2Module();
  const [linkTo, setLinkTo] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const isOccurrence = obligation.origin.kind === "occurrence";
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const sameSupplier = invoices.filter((i) => i.reviewStatus === "confirmed" && i.documentType === "invoice" && obligation.supplierId && i.supplier.id === obligation.supplierId);
  const untouched = obligation.bankMatchedCents === 0 && !obligation.manualPayment;

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      setProblems([]);
    } catch (e) {
      if (e instanceof PayablesValidationError) setProblems(e.reasons);
      else throw e;
    }
  };

  return (
    <Drawer
      open
      title={item?.reference ?? "Compromisso"}
      description={obligation.payeeName}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          {untouched && (
            <Button variant="tertiary" onClick={() => void run(async () => { await mod.cancelObligation.execute(obligation.id); onClose(); })}>
              Cancelar {isOccurrence ? "ocorrência" : "compromisso"}
            </Button>
          )}
          {item && item.openCents > 0 && <Button variant="primary" onClick={onPay}>Registar pagamento</Button>}
        </div>
      }
    >
      <dl>
        <Fact label="Tipo">{isOccurrence ? "Ocorrência de recorrência" : "Compromisso pontual"}</Fact>
        <Fact label="A quem">{obligation.payeeName}</Fact>
        <Fact label="Vencimento">{dmy(obligation.dueDate)}</Fact>
        <Fact label={obligation.estimated ? "Previsto" : "Valor"}>
          <span className="tabular-nums">{obligation.estimated ? `≈ ${eur(obligation.amountCents)}` : eur(obligation.amountCents)}</span>
        </Fact>
        <Fact label="Estado">{item ? <PaymentStateBadge state={item.state} /> : "—"}</Fact>
        {item?.missingInvoice && <Fact label="Fatura"><span className="text-amber-700">Falta a fatura</span></Fact>}
        {obligation.origin.kind === "commitment" && <Fact label="Documento">{obligation.origin.documentName ?? "—"}</Fact>}
        {obligation.origin.kind === "occurrence" && (
          <Fact label="Recorrência">
            {obligation.origin.recurrenceName} · <span className="text-ink-muted" title="A página Recorrências ainda não está no protótipo">Ver recorrência →</span>
          </Fact>
        )}
      </dl>

      {obligation.suggestedInvoiceIds.length > 0 && (
        <section className="mt-5">
          <h3 className="text-sm font-semibold text-navy-900">Possível fatura</h3>
          <p className="text-xs text-ink-muted">Enquanto não decidir, esta linha e a fatura contam a dobrar.</p>
          {obligation.suggestedInvoiceIds.map((id) => {
            const inv = byId.get(id);
            if (!inv) return null;
            return (
              <div key={id} className="mt-2 grid grid-cols-[minmax(0,1fr)_110px_auto] items-center gap-3 rounded-2xl border border-line-subtle px-3 py-2 text-sm">
                <span className="truncate text-navy-900">{inv.number}</span>
                <span className="text-right tabular-nums">{eur(inv.totalCents)}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="primary" onClick={() => void run(() => mod.linkInvoiceToObligation.execute(obligation.id, id))}>Associar</Button>
                  <Button size="sm" variant="tertiary" onClick={() => void run(() => mod.dismissSuggestion.execute(obligation.id, id))}>Não é esta</Button>
                </span>
              </div>
            );
          })}
        </section>
      )}

      {sameSupplier.length > 0 && (
        <section className="mt-5">
          <label className={LABEL} htmlFor="link-inv">Associar uma fatura deste fornecedor</label>
          <div className="flex gap-2">
            <select id="link-inv" className={`${FIELD} min-w-0 flex-1`} value={linkTo} onChange={(e) => setLinkTo(e.target.value)}>
              <option value="">Escolher fatura…</option>
              {sameSupplier.map((i) => (
                <option key={i.id} value={i.id}>{i.number} · {dmy(i.issueDate)} · {eur(i.totalCents)}</option>
              ))}
            </select>
            <Button variant="secondary" disabled={!linkTo} onClick={() => void run(() => mod.linkInvoiceToObligation.execute(obligation.id, linkTo))}>Associar</Button>
          </div>
        </section>
      )}
      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-sm text-red-700">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}
