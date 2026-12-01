import { useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AlertBanner, AppIcon, Button, EmptyState, SURFACE } from "../../../../components/ui/index.ts";
import { inPeriod, periodBounds, periodLabel, shiftPeriod } from "../../domain/entities/period.ts";
import { derivePaymentState, outstandingCents } from "../../domain/entities/payment-state.ts";
import { ACCEPTED_TYPES, needsAttention } from "../../domain/entities/received-document.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { dmy, eur, todayYmd } from "./format.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";
import { DueLabel } from "./DueLabel.tsx";
import { dueUrgency, isUrgent, sortByUrgency } from "../../domain/entities/due-date.ts";
import { PeriodSelector } from "./PeriodSelector.tsx";
import { usePeriod } from "./period-context.tsx";
import { variantPaths } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";
import { useSubmitFiles } from "./use-submit-files.ts";

const PATHS = variantPaths("c");

/**
 * Opção C — guiada: números que dizem o que fazer a seguir, uma zona grande para largar faturas e
 * a revisão cartão a cartão (um documento de cada vez, centrado).
 */
export function GuidedPage() {
  const mod = useFinanceV2Module();
  const navigate = useNavigate();
  const { invoices, documents, settings } = useFinanceData();
  const { period, setPeriod } = usePeriod();
  const { submit, feedback, clearFeedback } = useSubmitFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const today = todayYmd();

  const toReview = sortByUrgency(invoices.filter((i) => i.reviewStatus === "to_review"), today);
  // Por rever ainda não entrou em «A pagar»: avisar das que vencem em breve.
  const urgentToReview = toReview.filter((i) => isUrgent(dueUrgency(i.dueDate, today)));
  const attention = documents.filter(needsAttention);
  const withState = useMemo(
    () => invoices.filter((i) => i.reviewStatus === "confirmed").map((i) => ({ i, s: derivePaymentState({ totalCents: i.totalCents, bankMatchedCents: i.bankMatchedCents, manualPayment: i.manualPayment, dueDate: i.dueDate }, today) })),
    [invoices, today],
  );
  const overdue = withState.filter((x) => x.s.kind === "overdue");
  const monthEnd = periodBounds({ kind: "month", year: +today.slice(0, 4), index: +today.slice(5, 7) }).to;
  const dueThisMonth = withState.filter((x) => outstandingCents(x.s) > 0 && x.i.dueDate !== null && x.i.dueDate <= monthEnd);
  const recent = withState.filter((x) => inPeriod(period, x.i.issueDate)).sort((a, b) => b.i.issueDate.localeCompare(a.i.issueDate));

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void submit(e.dataTransfer.files);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <input ref={fileInput} type="file" multiple accept={ACCEPTED_TYPES.join(",")} className="hidden" onChange={(e) => { void submit(e.target.files); e.target.value = ""; }} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void submit(e.target.files); e.target.value = ""; }} />

      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-navy-900">Faturas</h1>
        <p className="mt-1 text-sm text-ink-secondary">
          {toReview.length > 0 ? `Tem ${toReview.length} ${toReview.length === 1 ? "fatura" : "faturas"} à espera de confirmação.` : "Está tudo em dia."}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Por rever" value={String(toReview.length)} tone={toReview.length > 0 ? "brand" : "neutral"}
          alert={urgentToReview.length > 0 ? `${urgentToReview.length} ${urgentToReview.length === 1 ? "vence" : "vencem"} nos próximos 7 dias ou já ${urgentToReview.length === 1 ? "venceu" : "venceram"}` : undefined}
          action={toReview.length > 0 ? <Button size="sm" variant="primary" onClick={() => navigate(PATHS.review(toReview[0]!.id))}>Começar revisão</Button> : null} />
        <Kpi label="Precisam de atenção" value={String(attention.length)} tone={attention.length > 0 ? "warning" : "neutral"}
          hint={attention.length > 0 ? attention.map((d) => d.fileName).join(", ") : "Nenhum documento com problemas"}
          action={attention.length > 0 ? <Button size="sm" variant="secondary" onClick={async () => navigate(PATHS.review(await mod.startManualEntry.execute(attention[0]!.id)))}>Lançar à mão</Button> : null} />
        <Kpi label="Em atraso" value={eur(overdue.reduce((s, x) => s + outstandingCents(x.s), 0))} tone={overdue.length > 0 ? "danger" : "neutral"} hint={`${overdue.length} ${overdue.length === 1 ? "fatura" : "faturas"}`} />
        <Kpi label="A pagar até ao fim do mês" value={eur(dueThisMonth.reduce((s, x) => s + outstandingCents(x.s), 0))} tone="neutral" hint={`${dueThisMonth.length} ${dueThisMonth.length === 1 ? "fatura" : "faturas"}`} />
      </div>

      <div
        onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${over ? "border-brand-500 bg-brand-50" : "border-line bg-surface-card"}`}
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-600"><AppIcon name="upload" size={22} /></span>
        <div>
          <p className="text-base font-semibold text-navy-900">Arraste as faturas para aqui</p>
          <p className="text-sm text-ink-secondary">PDF, JPG ou PNG · até 50 de uma vez · a leitura continua mesmo que saia</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => fileInput.current?.click()}>Escolher ficheiros</Button>
          <Button variant="secondary" icon={<AppIcon name="camera" size={16} />} onClick={() => cameraInput.current?.click()}>Tirar fotografia</Button>
        </div>
        {settings?.inboundEmailAddress && <p className="text-xs text-ink-muted">Ou peça aos fornecedores para enviarem para <span className="font-medium text-ink-secondary">{settings.inboundEmailAddress}</span></p>}
      </div>

      {feedback && feedback.rejected.length > 0 && (
        <AlertBanner tone="warning" title="Alguns ficheiros não foram enviados" action={<Button size="sm" variant="tertiary" onClick={clearFeedback}>Fechar</Button>}>
          {feedback.rejected.map((r) => <p key={r.fileName}>«{r.fileName}»: {r.reason === "type" ? "só PDF, JPG ou PNG" : "maior que 20 MB"}.</p>)}
        </AlertBanner>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-navy-900">Faturas confirmadas</h2>
          <PeriodSelector />
        </div>
        {recent.length === 0 ? (
          <div className={SURFACE}>
            <EmptyState title={`Sem faturas em ${periodLabel(period)}`} action={<Button size="sm" variant="secondary" onClick={() => setPeriod(shiftPeriod(period, -1))}>Ver {periodLabel(shiftPeriod(period, -1))}</Button>} />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map(({ i, s }) => (
              <button key={i.id} type="button" onClick={() => navigate(PATHS.review(i.id))} className={`${SURFACE} flex items-start gap-3 p-4 text-left transition-shadow hover:shadow-pop focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40`}>
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900/5 text-sm font-semibold text-navy-900" aria-hidden>
                  {i.supplier.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-navy-900">{i.supplier.name}</span>
                  <span className="block text-xs text-ink-secondary">{i.number} · {dmy(i.issueDate)}</span>
                  <span className="block text-xs"><DueLabel dueDate={i.dueDate} today={today} stillOpen={outstandingCents(s) > 0} /></span>
                  <span className="mt-2 block"><PaymentStateBadge state={s} /></span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-navy-900">{eur(i.totalCents)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
      <div className="h-20" aria-hidden />
    </div>
  );
}

function Kpi({ label, value, tone, hint, alert, action }: { label: string; value: string; tone: "brand" | "warning" | "danger" | "neutral"; hint?: string; alert?: string | undefined; action?: ReactNode }) {
  const accent = { brand: "text-brand-600", warning: "text-amber-700", danger: "text-red-700", neutral: "text-navy-900" }[tone];
  return (
    <div className={`${SURFACE} flex flex-col gap-2 p-4`}>
      <p className="text-xs font-medium text-ink-secondary">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${accent}`}>{value}</p>
      {hint && <p className="truncate text-xs text-ink-muted" title={hint}>{hint}</p>}
      {alert && <p className="text-xs font-medium text-red-700">{alert}</p>}
      {action && <div className="mt-auto pt-1">{action}</div>}
    </div>
  );
}
