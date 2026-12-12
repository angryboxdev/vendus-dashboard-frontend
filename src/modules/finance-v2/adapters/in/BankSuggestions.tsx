import { useEffect, useState } from "react";
import { AlertBanner, AppIcon, Button, StatusBadge, type StatusTone } from "../../../../components/ui/index.ts";
import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import type { BankConfirmationState, BankPaymentSuggestion } from "../../domain/ports/out/bank-suggestions.port.ts";
import { awaitsBankConfirmation, showsBankSuggestions, SUGGESTION_TIER_LABEL } from "../../domain/services/bank-suggestions.ts";
import { paymentStateOf } from "../../domain/services/invoice-sheet.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { dmy, eur } from "./format.ts";

const TIER_TONE: Record<1 | 2 | 3, StatusTone> = { 1: "success", 2: "neutral", 3: "warning" };

/**
 * «Possíveis pagamentos no banco» (B8). Nas faturas com mais de 30 dias de atraso e nas «Paga · a
 * confirmar no banco» (F4); nas outras a conciliação faz-se pela aba de conciliação bancária, com as
 * mesmas sugestões. Confirmar = conciliar. Em atraso: pede sempre uma segunda confirmação. A confirmar
 * no banco: 1 clique (D3), exceto quando só o valor coincide; e avisa quando o extrato já cobre a data
 * do pagamento sem o movimento (D4).
 */
export function BankSuggestions({ invoice, today }: { invoice: FinanceInvoice; today: string }) {
  const mod = useFinanceV2Module();
  const eligible = showsBankSuggestions(invoice, today);
  const awaiting = awaitsBankConfirmation(invoice, today);
  const [items, setItems] = useState<BankPaymentSuggestion[] | null>(null);
  const [bankState, setBankState] = useState<BankConfirmationState | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eligible) return;
    let alive = true;
    if (awaiting) {
      // A lista do servidor já traz as sugestões e o estado do extrato desta fatura.
      mod.getPendingBankConfirmations
        .execute()
        .then((list) => {
          if (!alive) return;
          const mine = list.find((p) => p.invoiceId === invoice.id);
          setItems(mine?.suggestions ?? []);
          setBankState(mine?.state ?? null);
        })
        .catch(() => alive && setItems([]));
    } else {
      mod.getBankSuggestions
        .execute([invoice.id])
        .then((r) => alive && setItems(r[invoice.id] ?? []))
        .catch(() => alive && setItems([]));
    }
    return () => {
      alive = false;
    };
  }, [eligible, awaiting, invoice.id, mod]);

  if (!eligible || items === null) return null;

  const confirm = async (s: BankPaymentSuggestion) => {
    setBusy(true);
    setError(null);
    try {
      await mod.confirmBankSuggestion.execute(invoice.id, s);
      setAsking(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível conciliar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-line-subtle pt-4" aria-label="Possíveis pagamentos no banco">
      <p className="flex items-center gap-2 text-sm font-semibold text-navy-900">
        <AppIcon name="pay" size={16} /> {awaiting ? "Confirmar o pagamento no banco" : "Possíveis pagamentos no banco"}
      </p>
      {items.length === 0 ? (
        awaiting && bankState === "no_movement_in_statement" ? (
          <div className="mt-2">
            <AlertBanner tone="warning" title="O extrato chegou sem este pagamento">
              O extrato já cobre o dia {dmy(paidOnOf(invoice, today))} e os dias seguintes e não tem um movimento com o valor pago. Confirme se o pagamento saiu mesmo da conta da empresa (ou de outra conta cujo extrato ainda não foi importado).
            </AlertBanner>
          </div>
        ) : (
          <p className="mt-1 text-sm text-ink-secondary">
            {awaiting ? "À espera do extrato: ainda nenhum movimento coincide com o valor pago." : "Nenhum movimento do extrato coincide com o valor em falta."}
          </p>
        )
      ) : (
        <>
          <p className="mt-1 text-xs text-ink-secondary">
            {awaiting
              ? "Movimentos do extrato ainda sem documento com o valor pago. Confirmar concilia e o pagamento fica confirmado no banco."
              : "Movimentos do extrato ainda sem documento com o valor em falta. Confirmar concilia e a fatura fica paga."}
          </p>
          {error && <div className="mt-2"><AlertBanner tone="danger" title="Não foi possível conciliar">{error}</AlertBanner></div>}
          <ul className="mt-2 divide-y divide-line-subtle rounded-xl border border-line-subtle">
            {items.map((s) => (
              <li key={s.movementId} className="text-sm">
                <div className="grid grid-cols-[84px_minmax(0,1fr)_100px_96px] items-center divide-x divide-line-subtle/70">
                  <span className="px-3 py-2 tabular-nums text-ink-secondary">{dmy(s.date)}</span>
                  <span className="min-w-0 px-3 py-2">
                    <span className="block truncate font-medium text-ink" title={s.description}>{s.description}</span>
                    <StatusBadge tone={TIER_TONE[s.tier]}>{SUGGESTION_TIER_LABEL[s.tier]}</StatusBadge>
                  </span>
                  <span className="px-3 py-2 text-right font-semibold tabular-nums text-ink">{eur(s.amountCents)}</span>
                  <span className="flex justify-center px-2 py-2">
                    {awaiting && s.tier !== 3 ? (
                      <Button size="sm" variant="primary" loading={busy} onClick={() => void confirm(s)}>Confirmar</Button>
                    ) : (
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => setAsking(asking === s.movementId ? null : s.movementId)}>É este</Button>
                    )}
                  </span>
                </div>
                {asking === s.movementId && (
                  <div className="flex flex-wrap items-center gap-2 bg-surface-soft px-3 py-2">
                    <span className="min-w-0 flex-1 text-xs text-ink">
                      Conciliar este movimento com {invoice.supplier.name} · {invoice.number}? {awaiting ? "O pagamento fica confirmado no banco." : "A fatura fica paga."}
                      {s.tier === 3 && <span className="block text-amber-700">Só o valor coincide: confira a descrição no extrato antes de confirmar.</span>}
                    </span>
                    <Button size="sm" variant="tertiary" disabled={busy} onClick={() => setAsking(null)}>Cancelar</Button>
                    <Button size="sm" variant="primary" loading={busy} onClick={() => void confirm(s)}>Conciliar</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Data do pagamento à mão («Paga · a confirmar no banco»). */
function paidOnOf(invoice: FinanceInvoice, today: string): string {
  const st = paymentStateOf(invoice, today);
  return st.kind === "paid_pending_bank" ? st.paidOn : invoice.issueDate;
}
