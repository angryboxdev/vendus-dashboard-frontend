import { StatusBadge, type StatusTone } from "../../../../components/ui/index.ts";
import { PAYMENT_STATE_LABEL, type PaymentState } from "../../domain/entities/payment-state.ts";
import { dmy, eur } from "./format.ts";

const TONE: Record<PaymentState["kind"], StatusTone> = {
  to_pay: "neutral",
  overdue: "danger",
  partially_paid: "warning",
  paid_pending_bank: "warning",
  paid_confirmed: "success",
  paid_off_bank: "success",
  paid_compensated: "success",
  paid_historical: "neutral",
};

/** O único estado de pagamento visível (ADR-0047), com o detalhe que interessa em cada caso. */
export function PaymentStateBadge({ state }: { state: PaymentState }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusBadge tone={TONE[state.kind]}>{PAYMENT_STATE_LABEL[state.kind]}</StatusBadge>
      {state.kind === "overdue" && <span className="pl-1 text-xs text-ink-muted">há {state.daysOverdue} {state.daysOverdue === 1 ? "dia" : "dias"}</span>}
      {state.kind === "partially_paid" && <span className="pl-1 text-xs text-ink-muted">falta {eur(state.remainingCents)}</span>}
      {(state.kind === "paid_pending_bank" || state.kind === "paid_historical") && <span className="pl-1 text-xs text-ink-muted">registada a {dmy(state.paidOn)}</span>}
    </span>
  );
}
